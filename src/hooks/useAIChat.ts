import { useState, useCallback, useRef, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLocation } from "react-router-dom";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";

// Daily quota tracking
interface QuotaInfo {
  used: number;
  limit: number;
  remaining: number;
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

const AI_CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-assistant`;

// Rate limiting on client side as additional protection
const RATE_LIMIT_WINDOW_MS = 60000;
const RATE_LIMIT_MAX_REQUESTS = 15;

export function useAIChat() {
  const { profile } = useAuth();
  const location = useLocation();
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  
  // Client-side rate limiting
  const requestTimestamps = useRef<number[]>([]);

  // Fetch quota on mount
  useEffect(() => {
    fetchQuota();
  }, []);

  const fetchQuota = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user?.id) return;

      const today = new Date().toISOString().split('T')[0];
      const { data } = await supabase
        .from('ai_usage_tracking')
        .select('message_count')
        .eq('user_id', session.user.id)
        .eq('usage_date', today)
        .maybeSingle();

      const used = data?.message_count || 0;
      const limit = 30; // Must match edge function
      setQuota({ used, limit, remaining: Math.max(0, limit - used) });
    } catch (e) {
      console.error('Failed to fetch quota:', e);
    }
  }, []);

  const checkClientRateLimit = useCallback((): boolean => {
    const now = Date.now();
    // Remove timestamps outside the window
    requestTimestamps.current = requestTimestamps.current.filter(
      ts => now - ts < RATE_LIMIT_WINDOW_MS
    );
    
    if (requestTimestamps.current.length >= RATE_LIMIT_MAX_REQUESTS) {
      return false;
    }
    
    requestTimestamps.current.push(now);
    return true;
  }, []);

  const sendMessage = useCallback(async (content: string) => {
    if (!content.trim() || isLoading) return;

    // Client-side rate limit check
    if (!checkClientRateLimit()) {
      toast({
        variant: "destructive",
        title: "Too Many Requests",
        description: "Please wait a moment before sending more messages.",
      });
      return;
    }

    // Basic client-side input validation
    const sanitizedContent = content.trim().slice(0, 2000);

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: "user",
      content: sanitizedContent,
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMessage]);
    setIsLoading(true);

    let assistantContent = "";
    const assistantId = `assistant-${Date.now()}`;

    // Create initial assistant message
    setMessages(prev => [
      ...prev,
      { id: assistantId, role: "assistant", content: "", timestamp: new Date() },
    ]);

    try {
      // Get the current session for authenticated requests
      const { data: { session } } = await supabase.auth.getSession();
      
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      
      // Use session token if available, otherwise use anon key
      if (session?.access_token) {
        headers["Authorization"] = `Bearer ${session.access_token}`;
      } else {
        headers["Authorization"] = `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`;
      }

      const response = await fetch(AI_CHAT_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({
          // Only send user/assistant messages, no system messages
          messages: [...messages, userMessage]
            .filter(m => m.role === 'user' || m.role === 'assistant')
            .map(m => ({
              role: m.role,
              content: m.content,
            })),
          context: {
            // Note: Role is verified server-side from JWT, not trusted from client
            currentPage: location.pathname,
            userName: profile?.full_name || profile?.email?.split("@")[0],
          },
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        
        if (response.status === 429) {
          // Check if it's quota exceeded vs rate limit
          if (errorData.quotaExceeded) {
            setQuota({ used: errorData.used, limit: errorData.limit, remaining: 0 });
            throw new Error(`Daily limit reached (${errorData.limit}/day). Try common questions for instant answers!`);
          }
          throw new Error("Too many requests. Please wait a moment and try again.");
        }
        
        throw new Error(errorData.error || `Request failed with status ${response.status}`);
      }

      // Update quota after successful response
      if (quota) {
        setQuota(prev => prev ? { ...prev, used: prev.used + 1, remaining: Math.max(0, prev.remaining - 1) } : null);
      }

      if (!response.body) {
        throw new Error("No response body");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        let newlineIndex: number;
        while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, newlineIndex);
          buffer = buffer.slice(newlineIndex + 1);

          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || line.trim() === "") continue;
          if (!line.startsWith("data: ")) continue;

          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") break;

          try {
            const parsed = JSON.parse(jsonStr);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              assistantContent += delta;
              setMessages(prev =>
                prev.map(m =>
                  m.id === assistantId ? { ...m, content: assistantContent } : m
                )
              );
            }
          } catch {
            // Incomplete JSON, put it back
            buffer = line + "\n" + buffer;
            break;
          }
        }
      }

      // Handle remaining buffer
      if (buffer.trim()) {
        for (let raw of buffer.split("\n")) {
          if (!raw) continue;
          if (raw.endsWith("\r")) raw = raw.slice(0, -1);
          if (raw.startsWith(":") || raw.trim() === "") continue;
          if (!raw.startsWith("data: ")) continue;
          const jsonStr = raw.slice(6).trim();
          if (jsonStr === "[DONE]") continue;
          try {
            const parsed = JSON.parse(jsonStr);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              assistantContent += delta;
              setMessages(prev =>
                prev.map(m =>
                  m.id === assistantId ? { ...m, content: assistantContent } : m
                )
              );
            }
          } catch {
            // Ignore
          }
        }
      }
    } catch (error) {
      console.error("AI chat error:", error);
      const errorMessage = error instanceof Error ? error.message : "Something went wrong";
      
      // Update assistant message with error
      setMessages(prev =>
        prev.map(m =>
          m.id === assistantId
            ? { ...m, content: `Sorry, I couldn't process that request. ${errorMessage}` }
            : m
        )
      );

      toast({
        variant: "destructive",
        title: "AI Assistant Error",
        description: errorMessage,
      });
    } finally {
      setIsLoading(false);
    }
  }, [messages, isLoading, profile, location.pathname, checkClientRateLimit, quota]);

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, []);

  return {
    messages,
    isLoading,
    sendMessage,
    clearMessages,
    quota,
    refreshQuota: fetchQuota,
  };
}
