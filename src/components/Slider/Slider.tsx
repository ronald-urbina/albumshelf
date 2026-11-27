import type { CSSProperties, InputHTMLAttributes } from "react";
import styled from "styled-components";

// Split-track slider: the played/filled part, a gap, a thin upright thumb,
// another gap, then the rest of the track. Drawn with plain elements
// positioned off --slider-pct (0–1); an invisible native range input sits
// on top for pointer, keyboard and screen reader handling.
// Parents can recolor it through --slider-fill / --slider-rest.
const Root = styled.div`
  --track-height: 8px;
  --thumb-width: 4px;
  --thumb-height: calc(var(--track-height) + 10px);
  --gap: 4px;
  --radius: 8px;
  // Where the thumb's left edge sits; it never leaves the track.
  --thumb-left: calc((100% - var(--thumb-width)) * var(--slider-pct));

  position: relative;
  height: var(--thumb-height);
  min-width: 48px;

  &[data-size="sm"] {
    --track-height: 6px;
    --thumb-width: 3px;
    --thumb-height: calc(var(--track-height) + 8px);
    --gap: 3px;
    --radius: 8px;
  }

  &[data-disabled="true"] {
    opacity: 0.5;
  }
`;

const Segment = styled.span`
  position: absolute;
  top: 50%;
  height: var(--track-height);
  border-radius: var(--radius);
  transform: translateY(-50%);
  pointer-events: none;
`;

const Fill = styled(Segment)`
  left: 0;
  width: max(0px, calc(var(--thumb-left) - var(--gap)));
  background: var(--slider-fill, ${({ theme }) => theme.color.accent});
`;

// Left and right both set: once the thumb reaches the end the width
// resolves to 0 and the segment disappears.
const Rest = styled(Segment)`
  left: calc(var(--thumb-left) + var(--thumb-width) + var(--gap));
  right: 0;
  background: var(--slider-rest, rgba(255, 255, 255, 0.2));
`;

const Thumb = styled.span`
  position: absolute;
  top: 0;
  left: var(--thumb-left);
  width: var(--thumb-width);
  height: var(--thumb-height);
  border-radius: var(--thumb-width);
  background: ${({ theme }) => theme.color.text};
  pointer-events: none;
  transition: transform 0.15s ease;

  ${Root}:hover:not([data-disabled='true']) & {
    transform: scaleY(1.15);
  }

  ${Root}:has(input:focus-visible) & {
    outline: 2px solid ${({ theme }) => theme.color.accent};
    outline-offset: 2px;
  }
`;

// Taller than the visible track so it's easy to grab.
const Input = styled.input`
  position: absolute;
  inset: -6px 0;
  width: 100%;
  height: calc(100% + 12px);
  margin: 0;
  opacity: 0;
  cursor: pointer;

  &:disabled {
    cursor: default;
  }
`;

interface SliderProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange" | "min" | "max" | "size" | "className" | "style"
> {
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
  size?: "sm" | "md";
  className?: string;
  style?: CSSProperties;
}

export function Slider({
  value,
  min = 0,
  max,
  onChange,
  size = "md",
  disabled,
  className,
  style,
  ...inputProps
}: SliderProps) {
  const range = max - min;
  const pct = range > 0 ? Math.min(1, Math.max(0, (value - min) / range)) : 0;

  return (
    <Root
      className={className}
      data-size={size}
      data-disabled={disabled ? "true" : "false"}
      style={{ ...style, "--slider-pct": pct } as CSSProperties}
    >
      <Fill />
      <Thumb />
      <Rest />
      <Input
        type="range"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        {...inputProps}
      />
    </Root>
  );
}
