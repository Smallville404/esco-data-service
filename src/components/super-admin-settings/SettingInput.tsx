import { useState, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Loader2, Save } from "lucide-react";

interface SettingInputProps {
  id: string;
  label: string;
  description?: string;
  value: string | number;
  onSave: (value: string | number) => void;
  type?: "text" | "number" | "email" | "tel";
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  suffix?: string;
}

export function SettingInput({
  id,
  label,
  description,
  value,
  onSave,
  type = "text",
  placeholder,
  disabled,
  loading,
  suffix,
}: SettingInputProps) {
  const [localValue, setLocalValue] = useState(String(value));
  const isDirtyRef = useRef(false);

  // Only sync from props when user hasn't made local edits
  useEffect(() => {
    if (!isDirtyRef.current) {
      setLocalValue(String(value));
    }
  }, [value]);

  const hasChanges = localValue !== String(value);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    isDirtyRef.current = true;
    setLocalValue(e.target.value);
  };

  const handleSave = () => {
    const finalValue = type === "number" ? Number(localValue) : localValue;
    isDirtyRef.current = false;
    onSave(finalValue);
  };

  return (
    <div className="sneat-settings-field">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="platform-settings-label text-sm">
          {label}
        </Label>
        {description && (
          <p className="platform-settings-hint">{description}</p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <div className="flex-1 relative">
          <Input
            id={id}
            type={type}
            value={localValue}
            onChange={handleChange}
            placeholder={placeholder}
            disabled={disabled}
            className={cn("sneat-settings-input", suffix && "pr-16")}
          />
          {suffix && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
              {suffix}
            </span>
          )}
        </div>
        {hasChanges && (
          <Button
            size="sm"
            onClick={handleSave}
            disabled={loading}
            className="sneat-settings-save-btn shrink-0 h-10 px-3"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
          </Button>
        )}
      </div>
    </div>
  );
}
