import { useState, useRef, useEffect, KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  readOnly?: boolean;
}

export function CodeEditor({ value, onChange, className, readOnly = false }: CodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [lines, setLines] = useState<number[]>([]);

  useEffect(() => {
    const lineCount = value.split("\n").length;
    setLines(Array.from({ length: Math.max(1, lineCount) }, (_, i) => i + 1));
  }, [value]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (readOnly) return;
    
    if (e.key === "Tab") {
      e.preventDefault();
      const start = e.currentTarget.selectionStart;
      const end = e.currentTarget.selectionEnd;
      
      const newValue = value.substring(0, start) + "    " + value.substring(end);
      onChange(newValue);
      
      // Move cursor after the inserted spaces
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 4;
          textareaRef.current.selectionEnd = start + 4;
        }
      });
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const lineNumbers = e.currentTarget.previousElementSibling;
    if (lineNumbers) {
      lineNumbers.scrollTop = e.currentTarget.scrollTop;
    }
  };

  return (
    <div className={cn("relative flex w-full h-full bg-card rounded-md border border-input overflow-hidden font-mono text-sm editor-textarea-container focus-within:ring-1 focus-within:ring-ring", className)}>
      <div className="flex flex-col items-end w-12 bg-muted/30 py-4 border-r border-border shrink-0 select-none overflow-hidden text-muted-foreground pr-2 font-mono" style={{ scrollbarWidth: 'none' }}>
        {lines.map((line) => (
          <div key={line} className="h-6 leading-6 opacity-50">{line}</div>
        ))}
      </div>
      
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onScroll={handleScroll}
        readOnly={readOnly}
        spellCheck={false}
        className="flex-1 w-full h-full p-4 bg-transparent resize-none outline-none text-foreground leading-6 whitespace-pre"
        style={{
          fontFamily: "var(--font-mono)",
        }}
      />
    </div>
  );
}
