export default function PerfumeLoader({ label = 'Distilling fragrance data...' }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center select-none">
      <div className="relative w-14 h-16 flex items-center justify-center">
        {/* Animated mist dots */}
        <svg
          viewBox="0 0 64 72"
          className="w-14 h-16"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <g className="animate-mist">
            <circle cx="22" cy="10" r="2" fill="#D97706" opacity="0.6" />
            <circle cx="32" cy="6" r="2.5" fill="#B45309" opacity="0.8" />
            <circle cx="42" cy="11" r="1.8" fill="#F59E0B" opacity="0.6" />
          </g>
          {/* Perfume flacon */}
          <g className="animate-bottle">
            <rect x="26" y="15" width="12" height="7" rx="2" fill="#1C1917" />
            <rect x="28" y="22" width="8" height="4" fill="#D97706" />
            <rect
              x="16"
              y="26"
              width="32"
              height="36"
              rx="8"
              fill="#FEF3C7"
              stroke="#1C1917"
              strokeWidth="2.2"
            />
            <rect x="20" y="38" width="24" height="20" rx="5" fill="#FDE68A" />
            <rect x="22" y="34" width="20" height="12" rx="2" fill="#FFFFFF" stroke="#D97706" strokeWidth="1" />
            <text
              x="32"
              y="42"
              textAnchor="middle"
              fontSize="6"
              fontWeight="700"
              fill="#1C1917"
              fontFamily="serif"
            >
              FEE
            </text>
          </g>
        </svg>
      </div>
      <p className="mt-2 text-xs font-medium tracking-wide text-stone-500">{label}</p>
    </div>
  );
}
