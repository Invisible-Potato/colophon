type SegmentedProps<Value extends string> = {
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
};

export function Segmented<Value extends string>({
  label,
  options,
  value,
  onChange,
}: SegmentedProps<Value>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex w-fit max-w-full flex-wrap rounded-sm border border-rule-strong"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            // No clipping on the group, and a raised stacking order, keep the focus ring whole.
            className={`type-button cursor-pointer px-16 py-8 transition-colors duration-(--motion-fast) ease-out first:rounded-l-sm last:rounded-r-sm focus-visible:relative focus-visible:z-10 pointer-coarse:min-h-target-min ${
              selected ? "bg-accent text-on-accent" : "text-ink hover:bg-accent-wash"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
