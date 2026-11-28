import { useEffect, useRef } from "react";

export default function OtpInput({
  length = 6,
  value = "",
  onChange,
  onComplete,
  invalid = false,
  disabled = false,
  autoFocus = false,
  idPrefix = "otp-digit",
}) {
  const inputsRef = useRef([]);
  const digits = Array.from({ length }, (_, index) => value[index] || "");

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputsRef.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  function focusBox(index) {
    const clamped = Math.max(0, Math.min(length - 1, index));
    const el = inputsRef.current[clamped];
    if (el) {
      el.focus();
      el.select();
    }
  }

  function commitDigits(nextDigits, nextFocusIndex) {
    const nextValue = nextDigits.join("").slice(0, length);
    const completedFresh = value.length < length && nextValue.length === length;
    onChange(nextValue);
    if (typeof nextFocusIndex === "number") {
      requestAnimationFrame(() => focusBox(nextFocusIndex));
    }
    if (completedFresh && onComplete) {
      onComplete(nextValue);
    }
  }

  function handleChange(index, rawValue) {
    const cleaned = rawValue.replace(/\D/g, "");
    if (!cleaned) {
      const next = [...digits];
      next[index] = "";
      commitDigits(next);
      return;
    }

    // Handle paste or OS autofill inserting multiple digits at once
    if (cleaned.length > 1) {
      const next = [...digits];
      const start = cleaned.length >= length ? 0 : index;
      for (let offset = 0; offset < cleaned.length && start + offset < length; offset += 1) {
        next[start + offset] = cleaned[offset];
      }
      const nextFocus = Math.min(length - 1, start + cleaned.length);
      commitDigits(next, nextFocus);
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    commitDigits(next, index < length - 1 ? index + 1 : index);
  }

  function handleKeyDown(index, event) {
    if (event.key === "Backspace") {
      event.preventDefault();
      const next = [...digits];
      if (next[index]) {
        next[index] = "";
        commitDigits(next, index);
      } else if (index > 0) {
        next[index - 1] = "";
        commitDigits(next, index - 1);
      }
      return;
    }

    if (event.key === "Delete") {
      event.preventDefault();
      if (digits[index]) {
        const next = [...digits];
        next[index] = "";
        commitDigits(next, index);
      }
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (index > 0) focusBox(index - 1);
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      if (index < length - 1) focusBox(index + 1);
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      focusBox(0);
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      focusBox(length - 1);
    }
  }

  function handlePaste(index, event) {
    event.preventDefault();
    const pasted = (event.clipboardData?.getData("text") || "").replace(/\D/g, "");
    if (!pasted) return;
    const next = [...digits];
    const start = pasted.length >= length ? 0 : index;
    for (let offset = 0; offset < pasted.length && start + offset < length; offset += 1) {
      next[start + offset] = pasted[offset];
    }
    const nextFocus = Math.min(length - 1, start + pasted.length);
    commitDigits(next, nextFocus);
  }

  return (
    <div
      className={`otp-boxes ${invalid ? "is-invalid" : ""}`}
      role="group"
      aria-label={`Mã xác nhận ${length} chữ số`}
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputsRef.current[index] = el;
          }}
          id={`${idPrefix}-${index}`}
          className={`otp-box ${digit ? "is-filled" : ""}`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          aria-label={`Chữ số thứ ${index + 1}`}
          aria-invalid={invalid}
          disabled={disabled}
          value={digit}
          placeholder="·"
          onFocus={(event) => event.target.select()}
          onChange={(event) => handleChange(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={(event) => handlePaste(index, event)}
        />
      ))}
    </div>
  );
}
