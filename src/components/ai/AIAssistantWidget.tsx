import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useAIChat, Message } from "@/hooks/useAIChat";
import { useNavigate } from "react-router-dom";
import {
  X,
  Send,
  Loader2,
  Minimize2,
  Maximize2,
  Trash2,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import rexaAvatar from "@/assets/rexa-avatar.png";

const QUICK_PROMPTS = [
  "How do I place an order?",
  "Check my wallet balance",
  "Setup my storefront",
  "Explain pricing tiers",
];

export function AIAssistantWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const { messages, isLoading, sendMessage, clearMessages, quota } = useAIChat();

  const handleNavigate = (path: string) => {
    navigate(path);
    setIsOpen(false); // Close the widget after navigation
  };

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && !isMinimized) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen, isMinimized]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputValue.trim() && !isLoading) {
      sendMessage(inputValue);
      setInputValue("");
    }
  };

  const handleQuickPrompt = (prompt: string) => {
    sendMessage(prompt);
  };

  return (
    <>
      {/* Floating Button - positioned above LiveChatWidget on mobile (LiveChat is at bottom-20) */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-36 right-4 md:bottom-24 z-50 h-14 w-14 rounded-full bg-gradient-to-br from-primary to-primary/80 text-primary-foreground shadow-lg hover:shadow-xl transition-all duration-300 hover:scale-105 flex items-center justify-center group"
          aria-label="Open AI Assistant"
        >
          <Sparkles className="h-6 w-6 group-hover:animate-pulse" />
          <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-green-500 border-2 border-background animate-pulse" />
        </button>
      )}

      {/* Chat Widget */}
      {isOpen && (
        <div
          className={cn(
            "fixed z-50 bg-background border border-border rounded-2xl shadow-2xl transition-all duration-300 flex flex-col",
            isMinimized
              ? "bottom-36 right-4 md:bottom-24 w-72 h-14"
              : "bottom-36 right-4 left-4 md:left-auto md:bottom-24 md:w-[380px] h-[520px] max-h-[70vh]"
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between p-3 border-b border-border bg-gradient-to-r from-primary/10 to-primary/5 rounded-t-2xl">
            <div className="flex items-center gap-2">
              <div className="relative">
                <img 
                  src={rexaAvatar} 
                  alt="Rexa" 
                  className="h-9 w-9 rounded-full object-cover"
                />
                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-green-500 border-2 border-background" />
              </div>
              <div className="flex flex-col">
                <span className="font-semibold text-sm">Rexa</span>
                <span className="text-xs text-muted-foreground">
                  {isLoading ? "Thinking..." : quota ? `${quota.remaining}/${quota.limit} msgs left` : "Online"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  onClick={clearMessages}
                  title="Clear chat"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setIsMinimized(!isMinimized)}
              >
                {isMinimized ? (
                  <Maximize2 className="h-4 w-4" />
                ) : (
                  <Minimize2 className="h-4 w-4" />
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setIsOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Content (hidden when minimized) */}
          {!isMinimized && (
            <>
              {/* Messages */}
              <ScrollArea className="flex-1 p-4">
                {messages.length === 0 ? (
                  <div className="space-y-4">
                    <div className="text-center py-6">
                      <img 
                        src={rexaAvatar} 
                        alt="Rexa" 
                        className="h-16 w-16 mx-auto rounded-full object-cover mb-4"
                      />
                      <h3 className="font-semibold text-lg">
                        Hi! I'm Rexa 👋
                      </h3>
                      <p className="text-muted-foreground text-sm mt-1">
                        I can help you navigate the app, place orders, and more!
                      </p>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground font-medium px-1">
                        Quick actions:
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {QUICK_PROMPTS.map((prompt) => (
                          <button
                            key={prompt}
                            onClick={() => handleQuickPrompt(prompt)}
                            className="text-left text-xs p-2.5 rounded-lg border border-border hover:bg-accent hover:border-primary/30 transition-colors"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {messages.map((message) => (
                      <MessageBubble key={message.id} message={message} onNavigate={handleNavigate} />
                    ))}
                    {isLoading && messages[messages.length - 1]?.content === "" && (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span className="text-sm">Thinking...</span>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </ScrollArea>

              {/* Input */}
              <form onSubmit={handleSubmit} className="p-3 border-t border-border">
                <div className="flex gap-2">
                  <Input
                    ref={inputRef}
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder="Ask me anything..."
                    disabled={isLoading}
                    className="flex-1 h-10"
                  />
                  <Button
                    type="submit"
                    size="icon"
                    disabled={!inputValue.trim() || isLoading}
                    className="h-10 w-10 shrink-0"
                  >
                    {isLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
}

// Parse navigation links from AI response: [[nav:/path|Label]]
function parseNavigationLinks(content: string): Array<{ type: 'text' | 'nav'; value: string; path?: string; label?: string }> {
  const parts: Array<{ type: 'text' | 'nav'; value: string; path?: string; label?: string }> = [];
  const navRegex = /\[\[nav:(\/[^\]|]+)\|([^\]]+)\]\]/g;
  
  let lastIndex = 0;
  let match;
  
  while ((match = navRegex.exec(content)) !== null) {
    // Add text before the match
    if (match.index > lastIndex) {
      parts.push({ type: 'text', value: content.slice(lastIndex, match.index) });
    }
    
    // Add navigation link
    parts.push({
      type: 'nav',
      value: match[0],
      path: match[1],
      label: match[2]
    });
    
    lastIndex = match.index + match[0].length;
  }
  
  // Add remaining text
  if (lastIndex < content.length) {
    parts.push({ type: 'text', value: content.slice(lastIndex) });
  }
  
  return parts;
}

function MessageBubble({ message, onNavigate }: { message: Message; onNavigate: (path: string) => void }) {
  const isUser = message.role === "user";

  // Parse content for navigation links
  const parsedContent = !isUser && message.content 
    ? parseNavigationLinks(message.content)
    : [];

  const hasNavLinks = parsedContent.some(p => p.type === 'nav');

  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm",
          isUser
            ? "bg-primary text-primary-foreground rounded-br-md"
            : "bg-muted rounded-bl-md"
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : message.content ? (
          <div className="space-y-2">
            <div className="prose prose-sm dark:prose-invert max-w-none [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
              {/* Render content with navigation links inline */}
              {parsedContent.map((part, idx) => {
                if (part.type === 'nav' && part.path && part.label) {
                  return (
                    <button
                      key={idx}
                      onClick={() => onNavigate(part.path!)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md bg-primary/10 text-primary hover:bg-primary/20 font-medium transition-colors text-xs"
                    >
                      {part.label}
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  );
                }
                return <ReactMarkdown key={idx}>{part.value}</ReactMarkdown>;
              })}
            </div>
            
            {/* Show navigation buttons at the bottom for easy access */}
            {hasNavLinks && (
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border/50">
                {parsedContent
                  .filter(p => p.type === 'nav')
                  .map((nav, idx) => (
                    <Button
                      key={idx}
                      variant="outline"
                      size="sm"
                      onClick={() => onNavigate(nav.path!)}
                      className="h-7 text-xs gap-1 bg-background hover:bg-primary hover:text-primary-foreground"
                    >
                      {nav.label}
                      <ArrowRight className="h-3 w-3" />
                    </Button>
                  ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-foreground/30 animate-bounce" />
            <span className="w-2 h-2 rounded-full bg-foreground/30 animate-bounce [animation-delay:0.2s]" />
            <span className="w-2 h-2 rounded-full bg-foreground/30 animate-bounce [animation-delay:0.4s]" />
          </div>
        )}
      </div>
    </div>
  );
}
