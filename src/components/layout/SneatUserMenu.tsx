import { forwardRef, type ReactNode, type ComponentPropsWithoutRef } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function getAvatarInitials(name: string | null | undefined, email: string) {
  if (name) {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  }
  return email.slice(0, 2).toUpperCase();
}

type AvatarTriggerProps = ComponentPropsWithoutRef<"button"> & {
  avatarUrl?: string | null;
  name?: string | null;
  email?: string;
  size?: "sm" | "md";
};

export const SneatAvatarTrigger = forwardRef<HTMLButtonElement, AvatarTriggerProps>(
  function SneatAvatarTrigger(
    { avatarUrl, name, email, size = "md", className, type = "button", ...props },
    ref,
  ) {
    const initials = getAvatarInitials(name, email || "U");
    const dim = size === "sm" ? "h-9 w-9" : "h-10 w-10";

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "sneat-avatar-trigger inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 outline-none transition-opacity hover:opacity-90",
          "focus-visible:ring-2 focus-visible:ring-[#f97316]/40 focus-visible:ring-offset-2",
          className,
        )}
        {...props}
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={name || "Profile"}
            className={cn(dim, "rounded-full object-cover ring-2 ring-white shadow-sm")}
          />
        ) : (
          <span
            className={cn(
              dim,
              "inline-flex items-center justify-center rounded-full bg-[#fff7ed] text-xs font-bold text-[#f97316] ring-2 ring-white shadow-sm",
            )}
          >
            {initials}
          </span>
        )}
      </button>
    );
  },
);

function SneatMenuDivider() {
  return <div className="my-1 h-px bg-[#e4e6eb]" role="separator" />;
}

function SneatMenuItemButton({
  icon: Icon,
  label,
  onClick,
  showChevron,
  destructive,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  showChevron?: boolean;
  destructive?: boolean;
  disabled?: boolean;
}) {
  return (
    <DropdownMenuItem
      disabled={disabled}
      onSelect={(event) => {
        event.preventDefault();
        onClick();
      }}
      className={cn(
        "sneat-menu-item cursor-pointer rounded-none border-0 p-0 focus:bg-transparent data-[highlighted]:bg-transparent",
        destructive && "focus:text-[#ff3e1d]",
      )}
    >
      <span
        className={cn(
          "flex w-full items-center gap-3 px-4 py-2.5 text-sm font-medium transition-colors",
          destructive
            ? "text-[#ff3e1d] hover:bg-[#fff0f0]"
            : "text-[#566a7f] hover:bg-[rgba(67,89,113,0.06)]",
        )}
      >
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
            destructive ? "bg-[#ffe7e7] text-[#ff3e1d]" : "bg-[#f1f2f6] text-[#697a8d]",
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {showChevron && <ChevronRight className="h-4 w-4 shrink-0 text-[#c5cdd8]" />}
      </span>
    </DropdownMenuItem>
  );
}

export function SneatUserMenuHeader({
  avatarUrl,
  name,
  email,
  extra,
}: {
  avatarUrl?: string | null;
  name: string;
  email?: string | null;
  extra?: ReactNode;
}) {
  const initials = getAvatarInitials(name, email || "");

  return (
    <div className="border-b border-[#e4e6eb] px-4 py-3">
      <div className="flex items-center gap-3">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={name}
            className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-[#e4e6eb]"
          />
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#fff7ed] text-sm font-bold text-[#f97316]">
            {initials}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[#384152]">{name}</p>
          {email && (
            <p className="truncate text-xs font-normal text-[#a1acb8]">{email}</p>
          )}
        </div>
      </div>
      {extra ? <div className="mt-3">{extra}</div> : null}
    </div>
  );
}

export function SneatWalletStrip({ balance }: { balance: number }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-[#e4e6eb] bg-[#f8f9fb] px-3 py-2.5">
      <span className="text-xs font-semibold text-[#697a8d]">Wallet balance</span>
      <span className="text-sm font-bold text-[#f97316]">
        <span className="text-xs font-medium text-[#7b8494]">GHS </span>
        {balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </span>
    </div>
  );
}

export type SneatMenuItemConfig = {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  showChevron?: boolean;
  destructive?: boolean;
  disabled?: boolean;
};

export function SneatUserDropdown({
  avatarUrl,
  name,
  email,
  headerExtra,
  sections,
}: {
  avatarUrl?: string | null;
  name: string;
  email?: string | null;
  headerExtra?: ReactNode;
  sections: SneatMenuItemConfig[][];
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <SneatAvatarTrigger avatarUrl={avatarUrl} name={name} email={email || ""} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={10}
        collisionPadding={12}
        className={cn(
          "sneat-user-dropdown z-[200] w-[17.5rem] overflow-hidden rounded-lg border border-[#dbdade] bg-white p-0",
          "text-[#566a7f] shadow-[0_0.25rem_1.125rem_rgba(161,172,184,0.45)]",
          "data-[state=open]:opacity-100 data-[state=open]:visible",
        )}
      >
        <SneatUserMenuHeader
          avatarUrl={avatarUrl}
          name={name}
          email={email}
          extra={headerExtra}
        />
        <div className="py-1">
          {sections.map((group, groupIndex) => (
            <div key={groupIndex}>
              {groupIndex > 0 && <SneatMenuDivider />}
              {group.map((item) => (
                <SneatMenuItemButton key={item.label} {...item} />
              ))}
            </div>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
