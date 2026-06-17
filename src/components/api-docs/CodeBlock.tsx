import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Copy, Check } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import Prism from "prismjs";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-python";
import "prismjs/components/prism-markup";
import "prismjs/components/prism-markup-templating";
import "prismjs/components/prism-php";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-json";

interface CodeBlockProps {
  code: string;
  language: "javascript" | "python" | "php" | "bash" | "json";
  title?: string;
  showLineNumbers?: boolean;
}

export function CodeBlock({ code, language, title, showLineNumbers = true }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [highlightedCode, setHighlightedCode] = useState("");

  useEffect(() => {
    const highlighted = Prism.highlight(code, Prism.languages[language] || Prism.languages.javascript, language);
    setHighlightedCode(highlighted);
  }, [code, language]);

  const copyToClipboard = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    toast({ title: "Copied!", description: "Code copied to clipboard" });
    setTimeout(() => setCopied(false), 2000);
  };

  const lines = code.split("\n");

  return (
    <div className="relative group rounded-lg overflow-hidden border border-border bg-[#1e1e2e]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#181825] border-b border-[#313244]">
        <div className="flex items-center gap-2">
          <div className="flex gap-1.5">
            <div className="w-3 h-3 rounded-full bg-[#f38ba8]" />
            <div className="w-3 h-3 rounded-full bg-[#a6e3a1]" />
            <div className="w-3 h-3 rounded-full bg-[#f9e2af]" />
          </div>
          {title && <span className="text-xs text-[#a6adc8] ml-2">{title}</span>}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#6c7086] uppercase">{language}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={copyToClipboard}
            className="h-7 px-2 text-[#a6adc8] hover:text-[#cdd6f4] hover:bg-[#313244]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>

      {/* Code Content */}
      <div className="overflow-x-auto">
        <pre className="p-4 text-sm font-mono leading-relaxed">
          <code>
            {showLineNumbers ? (
              <table className="border-collapse">
                <tbody>
                  {lines.map((line, i) => (
                    <tr key={i} className="hover:bg-[#313244]/30">
                      <td className="pr-4 text-right text-[#6c7086] select-none w-8">{i + 1}</td>
                      <td 
                        className="text-[#cdd6f4]" 
                        dangerouslySetInnerHTML={{ 
                          __html: Prism.highlight(line || " ", Prism.languages[language] || Prism.languages.javascript, language) 
                        }} 
                      />
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <span 
                className="text-[#cdd6f4]" 
                dangerouslySetInnerHTML={{ __html: highlightedCode }} 
              />
            )}
          </code>
        </pre>
      </div>
    </div>
  );
}
