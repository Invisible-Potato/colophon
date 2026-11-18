import Link from "next/link";
import { useId, type ComponentProps } from "react";

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export type ButtonSize = "lg" | "md" | "sm";

const base =
  "inline-flex items-center justify-center gap-8 rounded-sm border transition-[color,background-color,border-color,box-shadow,translate] duration-(--motion-fast) ease-out pointer-coarse:min-h-target-min";

const sizes: Record<ButtonSize, string> = {
  lg: "type-body-compact px-24 py-12 font-semibold",
  md: "type-button px-16 py-8",
  sm: "type-button px-12 py-4",
};

const variants: Record<ButtonVariant, string> = {
  primary:
    "cursor-pointer border-accent bg-accent text-on-accent shadow-button duration-(--motion-lift) hover:border-accent-hover hover:bg-accent-hover hover:text-on-accent hover:shadow-hover motion-safe:hover:-translate-y-px",
  secondary: "cursor-pointer border-rule-strong text-ink hover:bg-accent-wash hover:text-ink",
  quiet: "cursor-pointer border-transparent text-accent hover:text-accent-hover",
  danger: "cursor-pointer border-critical text-critical hover:bg-accent-wash-soft hover:text-critical",
};

const unavailable = "cursor-not-allowed border-rule bg-rule text-ink-faint";

type StyleProps = { variant?: ButtonVariant; size?: ButtonSize };

type ButtonProps = Omit<ComponentProps<"button">, "className" | "disabled"> &
  StyleProps & {
    /** Disables the button. The reason is shown, because a dead control must explain itself. */
    disabledReason?: string;
  };

export function Button({
  variant = "secondary",
  size = "md",
  disabledReason,
  type = "button",
  onClick,
  children,
  ...rest
}: ButtonProps) {
  const reasonId = useId();

  if (!disabledReason) {
    return (
      <button
        {...rest}
        type={type}
        onClick={onClick}
        className={`${base} ${sizes[size]} ${variants[variant]}`}
      >
        {children}
      </button>
    );
  }

  return (
    <span className="inline-flex flex-col items-start gap-4">
      <button
        {...rest}
        type="button"
        aria-disabled="true"
        aria-describedby={reasonId}
        className={`${base} ${sizes[size]} ${unavailable}`}
      >
        {children}
      </button>
      <span id={reasonId} className="type-label font-normal text-ink-muted">
        {disabledReason}
      </span>
    </span>
  );
}

type ButtonLinkProps = Omit<ComponentProps<typeof Link>, "className"> & StyleProps;

export function ButtonLink({ variant = "primary", size = "md", ...rest }: ButtonLinkProps) {
  return <Link {...rest} className={`${base} ${sizes[size]} ${variants[variant]}`} />;
}
