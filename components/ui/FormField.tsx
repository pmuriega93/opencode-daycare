import { useId, type ChangeEvent } from "react";

type FormFieldProps = {
  label: string;
  name?: string;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  error?: string;
  invalid?: boolean;
  describedBy?: string;
  required?: boolean;
  textarea?: boolean;
  rows?: number;
  autoFocus?: boolean;
  className?: string;
  inputClassName?: string;
  labelClassName?: string;
};

export function FormField({
  label,
  name,
  type = "text",
  autoComplete,
  defaultValue,
  value,
  onChange,
  placeholder,
  error,
  invalid = false,
  describedBy,
  required = false,
  textarea = false,
  rows = 4,
  autoFocus = false,
  className = "",
  inputClassName = "",
  labelClassName = "",
}: FormFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const isInvalid = Boolean(error) || invalid;
  const describedByIds = [error ? errorId : null, describedBy]
    .filter(Boolean)
    .join(" ");

  const handleChange = (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    onChange?.(event.target.value);
  };

  const fieldClass = `w-full rounded-[14px] border-[1.5px] bg-white px-4 py-[14px] text-[15px] text-text placeholder:text-text-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-2 ${
    error ? "border-accent" : "border-line-input"
  } ${inputClassName}`;

  const shared = {
    id,
    name,
    autoComplete,
    placeholder,
    required,
    "aria-invalid": isInvalid ? true : undefined,
    "aria-describedby": describedByIds || undefined,
    "data-autofocus": autoFocus ? "" : undefined,
    value,
    defaultValue: value === undefined ? defaultValue : undefined,
    onChange: onChange ? handleChange : undefined,
  };

  return (
    <label htmlFor={id} className={`block ${className}`}>
      <span
        className={`mb-2 block text-[12px] tracking-[0.7px] text-text-3 ${
          labelClassName || "font-bold"
        }`}
      >
        {label}
      </span>
      {textarea ? (
        <textarea
          {...shared}
          rows={rows}
          className={`${fieldClass} min-h-[90px] resize-y leading-[1.5]`}
        />
      ) : (
        <input {...shared} type={type} className={fieldClass} />
      )}
      {error && (
        <span
          id={errorId}
          className="mt-1.5 block text-[12.5px] font-bold text-accent"
        >
          {error}
        </span>
      )}
    </label>
  );
}
