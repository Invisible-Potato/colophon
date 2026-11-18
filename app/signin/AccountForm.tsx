"use client";

import { AnimatePresence, LazyMotion, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PendingButton } from "@/components/Screen/PendingButton";
import { GlyphLine } from "@/components/Screen/parts";
import { Button } from "@/components/ui/Button";
import {
  normalizeUsername,
  PASSPHRASE_MIN_LENGTH,
  PASSWORD_MIN_LENGTH,
  validatePassphrase,
  validateSignIn,
  validateSignUp,
  type AccountDetails,
  type AccountErrors,
  type AccountField,
} from "@/lib/account";
import { motion as motionTokens } from "@/lib/tokens";

const loadMotionFeatures = () => import("./motion-features").then((module) => module.default);

const fieldClass =
  "type-body h-48 w-full rounded-sm border bg-surface px-12 text-ink transition-colors duration-(--motion-fast) focus:border-accent";

const accountNote = "Accounts are not connected yet, so nothing was created or sent.";
const EASE_OUT = [0.2, 0.7, 0.3, 1] as const;

const modes = {
  in: {
    tab: "Sign in",
    heading: "Welcome back.",
    action: "Sign in",
    foot: "Free, with no subscription. Your passphrase unlocks your synced questions, pins and cleaning steps in this browser. Files you open are read on this device.",
  },
  up: {
    tab: "Create account",
    heading: "Start your notebook.",
    action: "Continue",
    foot: "Free, with no subscription and no card. Next you set a passphrase that encrypts your synced work in this browser. Files you open are read on this device.",
  },
} as const;

type Mode = keyof typeof modes;
type Step = "details" | "passphrase" | "review";

const emptyDetails: AccountDetails = { fullName: "", username: "", email: "" };

function useTransitions() {
  const reduced = useReducedMotion();
  const seconds = (name: keyof typeof motionTokens) => (reduced ? 0 : motionTokens[name] / 1000);
  return {
    enter: { duration: seconds("motion-enter"), ease: EASE_OUT },
    quick: { duration: seconds("motion-lift"), ease: "easeOut" as const },
    leave: { duration: seconds("motion-fast"), ease: "easeOut" as const },
  };
}

/** Swaps content with a fade and a small rise, one piece leaving before the next arrives. */
function Swap({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  const { enter, leave } = useTransitions();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.div
        key={id}
        className={className}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0, transition: enter }}
        exit={{ opacity: 0, y: -6, transition: leave }}
      >
        {children}
      </m.div>
    </AnimatePresence>
  );
}

/** Lets the card grow and shrink smoothly when its content changes size. */
function SmoothHeight({ children }: { children: ReactNode }) {
  const { enter } = useTransitions();
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return (
    <m.div
      initial={false}
      animate={{ height }}
      transition={enter}
      // A clip margin keeps focus rings visible while the height is moving.
      style={{ overflow: "clip", overflowClipMargin: "var(--space-8)" }}
    >
      <div ref={contentRef}>{children}</div>
    </m.div>
  );
}

function FieldError({ id, error }: { id: string; error?: string }) {
  const { quick, leave } = useTransitions();
  return (
    <AnimatePresence initial={false}>
      {error && (
        <m.div
          key={error}
          id={id}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0, transition: quick }}
          exit={{ opacity: 0, transition: leave }}
        >
          <GlyphLine status="critical">{error}</GlyphLine>
        </m.div>
      )}
    </AnimatePresence>
  );
}

function StepHeading({ step, title }: { step: number; title: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <div>
      <p className="type-mono-figure text-ink-muted">Step {step} of 3</p>
      <h1 ref={headingRef} tabIndex={-1} className="type-display-title mt-4 outline-none">
        {title}
      </h1>
    </div>
  );
}

function Field({
  name,
  label,
  type = "text",
  autoComplete,
  hint,
  defaultValue,
  error,
}: {
  name: AccountField;
  label: string;
  type?: "text" | "email" | "password";
  autoComplete: string;
  hint?: string;
  defaultValue?: string;
  error?: string;
}) {
  const hintId = `${name}-hint`;
  const errorId = `${name}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-12">
        <label htmlFor={name} className="type-label">
          {label}
        </label>
        {hint && (
          <span id={hintId} className="type-mono-figure text-ink-muted">
            {hint}
          </span>
        )}
      </div>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`${fieldClass} ${error ? "border-critical" : "border-rule-strong"}`}
      />
      <FieldError id={errorId} error={error} />
    </div>
  );
}

function PassphraseStep({
  errors,
  onSubmit,
  onSkip,
  onBack,
}: {
  errors: AccountErrors;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onSkip: () => void;
  onBack: () => void;
}) {
  return (
    <div className="flex flex-col gap-16">
      <StepHeading step={2} title="Protect your synced work." />
      <p className="type-body-compact text-ink-muted">
        Your questions, pins and cleaning steps are encrypted in this browser before they sync. The
        passphrase is never sent to us, so use one that is different from your password.
      </p>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-16">
        <Field
          name="passphrase"
          label="Passphrase"
          type="password"
          autoComplete="off"
          hint={`${PASSPHRASE_MIN_LENGTH} characters or more`}
          error={errors.passphrase}
        />
        <Field
          name="confirmPassphrase"
          label="Confirm passphrase"
          type="password"
          autoComplete="off"
          error={errors.confirmPassphrase}
        />
        <div className="flex flex-col gap-4">
          <label className="type-nav flex cursor-pointer items-start gap-12 font-normal">
            <input
              type="checkbox"
              name="acknowledged"
              aria-invalid={errors.acknowledged ? true : undefined}
              aria-describedby={errors.acknowledged ? "acknowledged-error" : undefined}
              className="mt-4 size-16 shrink-0 accent-accent"
            />
            I understand that if I lose this passphrase, my synced work cannot be recovered by anyone.
          </label>
          <FieldError id="acknowledged-error" error={errors.acknowledged} />
        </div>
        <Button type="submit" variant="primary" size="lg">
          Set passphrase
        </Button>
      </form>
      <Button size="lg" onClick={onSkip}>
        Skip and keep sync off
      </Button>
      <Button variant="quiet" onClick={onBack}>
        Back to your details
      </Button>
    </div>
  );
}

function Review({
  details,
  syncEncrypted,
  onEdit,
}: {
  details: AccountDetails;
  syncEncrypted: boolean;
  onEdit: () => void;
}) {
  const rows = [
    { label: "Full name", value: details.fullName, mono: false },
    { label: "Username", value: details.username, mono: true },
    { label: "Email", value: details.email, mono: true },
    { label: "Password", value: "Set, and not shown here", mono: false },
    {
      label: "Sync",
      value: syncEncrypted ? "Encrypted with your passphrase" : "Off until you set a passphrase",
      mono: false,
    },
  ];

  return (
    <div className="flex flex-col gap-16">
      <StepHeading step={3} title="Check your details." />
      <dl className="border-t border-rule">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap justify-between gap-x-16 gap-y-4 border-b border-rule py-12">
            <dt className="type-label text-ink-muted">{row.label}</dt>
            <dd className={`min-w-0 break-words ${row.mono ? "type-mono-code" : "type-body-compact"}`}>{row.value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col">
        <PendingButton variant="primary" size="lg" align="stretch" note={accountNote}>
          Create account
        </PendingButton>
      </div>
      <Button size="lg" onClick={onEdit}>
        Edit details
      </Button>
      <p className="type-label font-normal text-ink-muted">
        Going back clears the password and passphrase fields.
      </p>
    </div>
  );
}

function AccountPanel() {
  const { enter } = useTransitions();
  const [mode, setMode] = useState<Mode>("in");
  const [errors, setErrors] = useState<AccountErrors>({});
  const [signInSubmitted, setSignInSubmitted] = useState(false);
  const [draft, setDraft] = useState<AccountDetails>(emptyDetails);
  const [step, setStep] = useState<Step>("details");
  const [syncEncrypted, setSyncEncrypted] = useState(false);
  const copy = modes[mode];

  function goToStep(next: Step) {
    setErrors({});
    setStep(next);
  }

  function handlePassphrase(event: FormEvent<HTMLFormElement>) {
    // The passphrase stays in the form fields and is dropped when this step closes.
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const found = validatePassphrase({
      passphrase: String(data.get("passphrase") ?? ""),
      confirmPassphrase: String(data.get("confirmPassphrase") ?? ""),
      acknowledged: data.get("acknowledged") === "on",
    });
    setErrors(found);
    const firstProblem = Object.keys(found)[0];
    if (firstProblem) {
      (form.elements.namedItem(firstProblem) as HTMLInputElement).focus();
      return;
    }
    setSyncEncrypted(true);
    setStep("review");
  }

  function chooseMode(next: Mode) {
    setMode(next);
    setErrors({});
    setSignInSubmitted(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    // Nothing is sent or kept until accounts exist. Passwords stay in the form fields.
    event.preventDefault();
    const form = event.currentTarget;
    const value = (name: AccountField) => String(new FormData(form).get(name) ?? "");

    const found =
      mode === "up"
        ? validateSignUp({
            fullName: value("fullName"),
            username: value("username"),
            email: value("email"),
            password: value("password"),
            confirmPassword: value("confirmPassword"),
          })
        : validateSignIn({ email: value("email"), password: value("password") });

    setErrors(found);
    const firstProblem = Object.keys(found)[0];
    if (firstProblem) {
      setSignInSubmitted(false);
      (form.elements.namedItem(firstProblem) as HTMLInputElement).focus();
      return;
    }

    if (mode === "in") {
      setSignInSubmitted(true);
      return;
    }
    setDraft({
      fullName: value("fullName").trim(),
      username: normalizeUsername(value("username")),
      email: value("email").trim(),
    });
    setStep("passphrase");
  }

  return (
    <div className="reveal w-full max-w-[calc(var(--space-96)*4.5)] rounded-md border border-rule bg-surface p-24 shadow-raised gutter:p-32">
      <SmoothHeight>
        <Swap id={step}>
          {step === "review" ? (
            <Review details={draft} syncEncrypted={syncEncrypted} onEdit={() => goToStep("details")} />
          ) : step === "passphrase" ? (
            <PassphraseStep
              errors={errors}
              onSubmit={handlePassphrase}
              onSkip={() => {
                setSyncEncrypted(false);
                goToStep("review");
              }}
              onBack={() => goToStep("details")}
            />
          ) : (
            <div className="flex flex-col gap-16">
              <Swap id={`heading-${mode}`}>
                {mode === "up" && <p className="type-mono-figure text-ink-muted">Step 1 of 3</p>}
                <h1 className={`type-display-title ${mode === "up" ? "mt-4" : ""}`}>{copy.heading}</h1>
              </Swap>

              <div role="tablist" aria-label="Account" className="flex gap-24 border-b border-rule">
                {(Object.keys(modes) as Mode[]).map((key) => {
                  const selected = key === mode;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => chooseMode(key)}
                      className={`type-body-compact relative -mb-px cursor-pointer pb-12 transition-colors duration-(--motion-fast) pointer-coarse:min-h-target-min ${
                        selected ? "font-semibold text-ink" : "font-medium text-ink-muted"
                      }`}
                    >
                      {modes[key].tab}
                      {selected && (
                        <m.span
                          layoutId="account-tab-indicator"
                          data-testid="tab-indicator"
                          transition={enter}
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-2 bg-accent"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col">
                <PendingButton size="lg" align="stretch" note={accountNote}>
                  Continue with Google
                </PendingButton>
              </div>

              <div className="type-mono-figure flex items-center gap-12 text-ink-muted">
                <span aria-hidden="true" className="h-px flex-1 bg-rule" />
                or with email
                <span aria-hidden="true" className="h-px flex-1 bg-rule" />
              </div>

              <Swap id={`form-${mode}`} className="flex flex-col gap-16">
                <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-16">
                  {mode === "up" && (
                    <>
                      <Field
                        name="fullName"
                        label="Full name"
                        autoComplete="name"
                        defaultValue={draft.fullName}
                        error={errors.fullName}
                      />
                      <Field
                        name="username"
                        label="Username"
                        autoComplete="username"
                        hint="letters, numbers, _"
                        defaultValue={draft.username}
                        error={errors.username}
                      />
                    </>
                  )}
                  <Field
                    name="email"
                    label="Email"
                    type="email"
                    autoComplete="email"
                    defaultValue={mode === "up" ? draft.email : undefined}
                    error={errors.email}
                  />
                  <Field
                    name="password"
                    label="Password"
                    type="password"
                    autoComplete={mode === "up" ? "new-password" : "current-password"}
                    hint={mode === "up" ? `${PASSWORD_MIN_LENGTH} characters or more` : undefined}
                    error={errors.password}
                  />
                  {mode === "up" && (
                    <Field
                      name="confirmPassword"
                      label="Confirm password"
                      type="password"
                      autoComplete="new-password"
                      error={errors.confirmPassword}
                    />
                  )}

                  <Button type="submit" variant="primary" size="lg">
                    {copy.action}
                  </Button>
                  <p role="status" className="type-label font-normal text-ink-muted empty:hidden">
                    {signInSubmitted && <span className="reveal block">{accountNote}</span>}
                  </p>
                </form>
                <p className="type-label font-normal text-ink-muted">{copy.foot}</p>
              </Swap>
            </div>
          )}
        </Swap>
      </SmoothHeight>
    </div>
  );
}

export function AccountForm() {
  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <AccountPanel />
    </LazyMotion>
  );
}
