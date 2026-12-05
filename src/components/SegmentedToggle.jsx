import { useEffect, useRef, useState } from 'react';

function buildScallopedPillPath(pills, height, padding = 4) {
  if (!pills.length || height <= 0) return '';

  const totalWidth = pills[pills.length - 1].right + padding;
  const radius = height / 2;

  if (pills.length === 1) {
    return [
      `M ${radius},0`,
      `L ${totalWidth - radius},0`,
      `A ${radius},${radius} 0 0,1 ${totalWidth - radius},${height}`,
      `L ${radius},${height}`,
      `A ${radius},${radius} 0 0,1 ${radius},0`,
      'Z',
    ].join(' ');
  }

  const scallops = pills.slice(0, -1).map((pill, index) => {
    const nextPill = pills[index + 1];
    const gapCenter = (pill.right + nextPill.left) / 2;
    const gap = Math.max(0, nextPill.left - pill.right);
    return {
      center: gapCenter,
      halfWidth: Math.max(8, Math.min(16, gap / 2 + 7)),
    };
  });
  const pinchDepth = Math.min(7, Math.max(4, height * 0.18));
  let path = `M ${radius},0`;

  for (const { center, halfWidth } of scallops) {
    const start = center - halfWidth;
    const end = center + halfWidth;
    path += ` L ${start},0`;
    path += ` C ${start + halfWidth * 0.55},0 ${center - halfWidth * 0.3},${pinchDepth} ${center},${pinchDepth}`;
    path += ` C ${center + halfWidth * 0.3},${pinchDepth} ${end - halfWidth * 0.55},0 ${end},0`;
  }

  path += ` L ${totalWidth - radius},0`;
  path += ` A ${radius},${radius} 0 0,1 ${totalWidth - radius},${height}`;

  for (let index = scallops.length - 1; index >= 0; index -= 1) {
    const { center, halfWidth } = scallops[index];
    const start = center - halfWidth;
    const end = center + halfWidth;
    path += ` L ${end},${height}`;
    path += ` C ${end - halfWidth * 0.55},${height} ${center + halfWidth * 0.3},${height - pinchDepth} ${center},${height - pinchDepth}`;
    path += ` C ${center - halfWidth * 0.3},${height - pinchDepth} ${start + halfWidth * 0.55},${height} ${start},${height}`;
  }

  path += ` L ${radius},${height}`;
  path += ` A ${radius},${radius} 0 0,1 ${radius},0 Z`;
  return path;
}

export default function SegmentedToggle({
  options,
  value,
  onChange,
  ariaLabel,
  theme = 'light',
  className = '',
}) {
  const containerRef = useRef(null);
  const buttonRefs = useRef([]);
  const [contour, setContour] = useState({ width: 0, height: 0, path: '' });
  const isDark = theme === 'dark';

  useEffect(() => {
    const updateContour = () => {
      const container = containerRef.current;
      if (!container) return;

      const pills = options
        .map((_, index) => {
          const button = buttonRefs.current[index];
          if (!button) return null;
          return {
            left: button.offsetLeft,
            right: button.offsetLeft + button.offsetWidth,
          };
        })
        .filter(Boolean);

      if (!pills.length) return;

      const padding = 4;
      const width = pills[pills.length - 1].right + padding;
      const height = container.offsetHeight;
      const path = buildScallopedPillPath(pills, height, padding);

      setContour((current) =>
        current.width === width && current.height === height && current.path === path
          ? current
          : { width, height, path }
      );
    };

    updateContour();

    const observer = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateContour);
    if (containerRef.current) observer?.observe(containerRef.current);
    buttonRefs.current.forEach((button) => {
      if (button) observer?.observe(button);
    });

    window.addEventListener('resize', updateContour);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateContour);
    };
  }, [options, value, theme]);

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={ariaLabel}
      className={`relative inline-flex max-w-full items-center overflow-x-auto p-1 ${className}`}
    >
      {contour.path && (
        <svg
          width={contour.width}
          height={contour.height}
          viewBox={`0 0 ${contour.width} ${contour.height}`}
          className="pointer-events-none absolute left-0 top-0 z-0"
          aria-hidden="true"
        >
          <path
            d={contour.path}
            fill={isDark ? '#342636' : '#FFFFFF'}
            stroke={isDark ? '#625264' : '#E2E4E9'}
            strokeWidth="1.25"
          />
        </svg>
      )}

      {options.map((option, index) => {
        const active = option.value === value;
        const activeStyles = isDark
          ? 'z-10 border border-white bg-gradient-to-r from-[#F6B2D8] to-[#DF63A8] text-white shadow-sm'
          : 'z-10 border border-transparent bg-[#D87C9A] text-white shadow-sm';
        const inactiveStyles = isDark
          ? 'z-10 border border-transparent bg-transparent text-[#F3EDF4] hover:text-white'
          : 'z-10 border border-transparent bg-transparent text-[#475569] hover:text-[#1E293B]';

        return (
          <button
            key={option.value}
            ref={(element) => {
              buttonRefs.current[index] = element;
            }}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={`relative whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold tracking-wide transition-all duration-200 ${
              index > 0 ? 'ml-1.5' : ''
            } ${active ? activeStyles : inactiveStyles}`}
          >
            {option.label}
            {option.count !== undefined && (
              <span className={`ml-1 ${active ? 'opacity-95' : 'opacity-75'}`}>
                · {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
