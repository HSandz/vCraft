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
  sprout: <path d="M4 21h16m-8 0v-7m0 2C6 16 3 13 3 8c5 0 9 2 9 8Zm0-2c0-6 3-9 9-9 0 5-3 9-9 9Z" />,
  bud: (
    <path d="M12 22v-8m0 4c-1.5-2.5-3.5-3.5-6-3.5m6 5c1.5-2.5 3.5-3.5 6-3.5M12 14c-5 0-7-4-6-8 1.7 0 3 .6 4 1.6C10 5 11 3 12 2c1 1 2 3 2 5.6 1-1 2.3-1.6 4-1.6 1 4-1 8-6 8Z" />
  ),
  priceTag: (
    <>
      <path d="M3 11.6V4.6A1.6 1.6 0 0 1 4.6 3h7L21 12.4 12.4 21 3 11.6Z" />
      <circle cx="8" cy="8" r="1.4" />
    </>
  ),
  bolt: <path d="M13 2.5 5 13.5h6L10.5 21.5l8-11H12.5L13 2.5Z" />,
  shield: (
    <path d="M12 3 4.5 6v5.6c0 4.5 3 8.1 7.5 9.4 4.5-1.3 7.5-4.9 7.5-9.4V6L12 3Zm-3.3 9.2 2.4 2.4 4.3-4.8" />
  ),
  weather: (
    <path d="M7 17.5a4.5 4.5 0 0 1-.7-8.9A6 6 0 0 1 17.8 9.6a4 4 0 0 1-.3 7.9H7Zm2.3 3.5.8-1.6m3.7 1.6.8-1.6" />
  ),
  bell: <path d="M6 17h12l-1.6-2.3V10a4.4 4.4 0 0 0-8.8 0v4.7L6 17Zm4 3a2 2 0 0 0 4 0" />,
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
  cutStem: (
    <path d="m5 21 8-11m-4 7c-.5-3-2-4-4-4 0 3 1.5 4.5 4 4Zm1-1c3-1 5-.5 6 1-2 2-4 2-6-1Zm2-5c-2-2-1.5-5 1-6 .7-2 3.5-2 4.6-.5 2 .2 3 2.3 2.1 4-.9 2-3.4 2.8-6.7 1.5m-5 8-2-1m2 1 1 3" />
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
