export default function BrandIcon() {
  return (
    <span className="brand-icon" aria-hidden="true">
      <img src="/images/man-dan-icon.png" alt="" />
      <span className="brand-icon-orbit">
        <svg className="brand-orbit-ball" viewBox="0 0 20 20" focusable="false">
          <circle cx="10" cy="10" r="9" fill="#f7fffc" stroke="#147b77" strokeWidth="1.4" />
          <path d="M10 5.1 13.2 7.5 12 11.4 8 11.4 6.8 7.5Z" fill="#148d84" />
          <path d="M10 2.4v2.7m-5.8 1.5 2.6.9m-1.9 6.2L8 11.4m7.8-4.8-2.6.9m1.9 6.2L12 11.4" fill="none" stroke="#148d84" strokeWidth="1" />
        </svg>
      </span>
    </span>
  );
}
