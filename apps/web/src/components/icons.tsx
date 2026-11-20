const paths = {
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="5.5" />
      <path d="m15 15 4.5 4.5" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  eye: (
    <>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M4 4l16 16M9 6.5c1-.35 2-.5 3-.5 6 0 10 6 10 6a16 16 0 0 1-3 3.4M6.1 8.2A18 18 0 0 0 2 12s4 6 10 6c1.5 0 3-.4 4.3-1" />
    </>
  ),
  upload: <path d="M12 16V3M7 8l5-5 5 5M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5" />,
  filter: <path d="M4 6h16M7 12h10m-7 6h4" />,
  link: (
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  arrowLeft: <path d="M19 12H5m6-6-6 6 6 6" />,
  scrollDown: <path d="M12 4v13m-5-5 5 5 5-5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  flower: (
    <>
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="6.5" r="2.2" />
      <circle cx="16.8" cy="9.2" r="2.2" />
      <circle cx="16.8" cy="14.8" r="2.2" />
      <circle cx="12" cy="17.5" r="2.2" />
      <circle cx="7.2" cy="14.8" r="2.2" />
      <circle cx="7.2" cy="9.2" r="2.2" />
    </>
  ),
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
