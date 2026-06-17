import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useAIChat, Message } from "@/hooks/useAIChat";
import {
  Send,
  Loader2,
  HelpCircle,
  ShoppingCart,
  Wallet,
  Store,
  BarChart3,
  RefreshCw,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import rexaAvatar from "@/assets/rexa-avatar.png";

const SUGGESTED_TOPICS = [
  {
    icon: ShoppingCart,
    title: "Placing Orders",
    prompts: [
      "How do I place a data order?",
      "How to do bulk orders?",
      "What happens if an order fails?",
    ],
  },
  {
    icon: Wallet,
    title: "Wallet & Payments",
    prompts: [
      "How do I top up my wallet?",
      "What payment methods are available?",
      "How to check my transaction history?",
    ],
  },
  {
    icon: Store,
    title: "Storefront",
    prompts: [
      "How do I setup my storefront?",
      "How to customize my store appearance?",
      "How do customers pay for orders?",
    ],
  },
  {
    icon: BarChart3,
    title: "Commissions & Analytics",
    prompts: [
      "How do commissions work?",
      "How to track my earnings?",
      "What are pricing tiers?",
    ],
  },
];

export default function AIAssistant() {
  const [inputValue, setInputValue] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { messages, isLoading, sendMessage, clearMessages } = useAIChat();

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img 
            src={rexaAvatar} 
            alt="Rexa" 
            className="h-12 w-12 rounded-xl object-cover"
          />
          <div>
            <h1 className="text-2xl font-bold">Rexa</h1>
            <p className="text-muted-foreground text-sm">
              Your smart helper for navigating RexaMart
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <Button variant="outline" onClick={clearMessages} className="gap-2">
            <RefreshCw className="h-4 w-4" />
            New Chat
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Chat Area */}
        <Card className="lg:col-span-2 flex flex-col h-[calc(100vh-220px)] min-h-[500px]">
          <CardHeader className="pb-3 border-b">
            <div className="flex items-center gap-2">
              <div className="relative">
                <img 
                  src={rexaAvatar} 
                  alt="Rexa" 
                  className="h-10 w-10 rounded-full object-cover"
                />
                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-green-500 border-2 border-background" />
              </div>
              <div>
                <CardTitle className="text-base">Rexa</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {isLoading ? "Thinking..." : "Always here to help"}
                </p>
              </div>
            </div>
          </CardHeader>

          <CardContent className="flex-1 flex flex-col p-0 overflow-hidden">
            {/* Messages */}
            <ScrollArea className="flex-1 px-4 py-4">
              {messages.length === 0 ? (
                <div className="space-y-6 py-8">
                  <div className="text-center">
                    <img 
                      src={rexaAvatar} 
                      alt="Rexa" 
                      className="h-20 w-20 mx-auto rounded-full object-cover mb-4"
                    />
                    <h3 className="font-semibold text-xl">
                      Welcome! I'm Rexa 👋
                    </h3>
                    <p className="text-muted-foreground mt-2 max-w-md mx-auto">
                      I can help you with orders, wallet management, storefront setup,
                      and answer any questions about the platform.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl mx-auto">
                    {["How do I place an order?", "Setup my storefront", "Check wallet balance", "Explain commissions"].map(
                      (prompt) => (
                        <button
                          key={prompt}
                          onClick={() => handleQuickPrompt(prompt)}
                          className="text-sm p-3 rounded-xl border border-border hover:bg-accent hover:border-primary/30 transition-all text-left"
                        >
                          {prompt}
                        </button>
                      )
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((message) => (
                    <MessageBubble key={message.id} message={message} />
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
            <form onSubmit={handleSubmit} className="p-4 border-t border-border">
              <div className="flex gap-3">
                <Input
                  ref={inputRef}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder="Ask me anything about RexaMart..."
                  disabled={isLoading}
                  className="flex-1 h-12 text-base"
                />
                <Button
                  type="submit"
                  size="lg"
                  disabled={!inputValue.trim() || isLoading}
                  className="h-12 px-6"
                >
                  {isLoading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Send className="h-5 w-5" />
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Suggested Topics Sidebar */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <HelpCircle className="h-4 w-4" />
                Suggested Topics
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {SUGGESTED_TOPICS.map((topic) => (
                <div key={topic.title}>
                  <div className="flex items-center gap-2 text-sm font-medium mb-2">
                    <topic.icon className="h-4 w-4 text-primary" />
                    {topic.title}
                  </div>
                  <div className="space-y-1.5">
                    {topic.prompts.map((prompt) => (
                      <button
                        key={prompt}
                        onClick={() => handleQuickPrompt(prompt)}
                        className="w-full text-left text-xs p-2 rounded-lg hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-primary/10 to-primary/5 border-primary/20">
            <CardContent className="pt-6">
              <div className="text-center space-y-2">
                <img 
                  src={rexaAvatar} 
                  alt="Rexa" 
                  className="h-10 w-10 mx-auto rounded-full object-cover"
                />
                <p className="text-sm font-medium">Need more help?</p>
                <p className="text-xs text-muted-foreground">
                  If Rexa can't help, contact your admin for support via the live chat.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";

  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[80%] rounded-2xl px-4 py-3",
          isUser
            ? "bg-primary text-primary-foreground rounded-br-md"
            : "bg-muted rounded-bl-md"
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : message.content ? (
          <div className="prose prose-sm dark:prose-invert max-w-none [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_ul]:my-2 [&_ol]:my-2 [&_li]:my-0.5">
            <ReactMarkdown>{message.content}</ReactMarkdown>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 py-1">
            <span className="w-2 h-2 rounded-full bg-foreground/30 animate-bounce" />
            <span className="w-2 h-2 rounded-full bg-foreground/30 animate-bounce [animation-delay:0.2s]" />
            <span className="w-2 h-2 rounded-full bg-foreground/30 animate-bounce [animation-delay:0.4s]" />
          </div>
        )}
      </div>
    </div>
  );
}
