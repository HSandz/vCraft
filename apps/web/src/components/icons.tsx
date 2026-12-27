const paths = {
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="5.5" />
      <path d="m15 15 4.5 4.5" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  x: <path d="m7 7 10 10M17 7 7 17" />,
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
  external: (
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  ),
  upload: <path d="M12 16V3M7 8l5-5 5 5M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5" />,
  filter: <path d="M4 6h16M7 12h10m-7 6h4" />,
  link: (
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  ),
  linkOff: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
      <path d="M4 4l16 16" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  checkCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  alertTriangle: (
    <>
      <path d="M12 3.5 2.8 19.5h18.4L12 3.5Z" />
      <path d="M12 10v4.5M12 17h.01" />
    </>
  ),
  xCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6m0-6-6 6" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="14" r="4.5" />
      <path d="M11.3 10.8 19.5 3m-3 3 2.5 2.5m-4.5-1.5 1.5 1.5" />
    </>
  ),
  bell: (
    <>
      <path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 4.5 1.8 6 2.5 6.5H4c.7-.5 2.5-2 2.5-6.5Z" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 19.5a7 7 0 0 1 14 0" />
    </>
  ),
  layoutGrid: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
    </>
  ),
  fileText: (
    <>
      <path d="M7 3.5h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1Z" />
      <path d="M14 3.5v4h4M9 12h6M9 16h4" />
    </>
  ),
  package: (
    <>
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="M12 12 20 7.5M12 12v9M12 12 4 7.5M8 5.2l8 4.5" />
    </>
  ),
  sprout: (
    <>
      <path d="M12 20V9" />
      <path d="M12 13c0-3.5 3-6 7-6 0 4-3 6-7 6Z" />
      <path d="M12 10c0-3.5-3-6-7-6 0 4 3 6 7 6Z" />
    </>
  ),
  qrCode: (
    <>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M14 14h2v2h-2zm4 0h2v2h-2zm-4 4h2v2h-2zm4 2h2v-2" />
    </>
  ),
  users: (
    <>
      <circle cx="9.5" cy="8.5" r="3" />
      <path d="M3.5 19a6 6 0 0 1 12 0" />
      <circle cx="16.5" cy="9" r="2.2" />
      <path d="M16.5 13.5a4.8 4.8 0 0 1 4 4.5" />
    </>
  ),
  newspaper: (
    <>
      <path d="M4 5.5h13v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-13Z" />
      <path d="M17 8.5h3v10a2 2 0 0 1-2 2h-1M8 9.5h5v4H8zm0 7h6" />
    </>
  ),
  mapPin: (
    <>
      <path d="M12 21s6-5.2 6-10.5a6 6 0 1 0-12 0C6 15.8 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2.2" />
    </>
  ),
  flag: (
    <>
      <path d="M5 20V4" />
      <path d="M5 5h12l-2.2 4 2.2 4H5" />
    </>
  ),
  shieldCheck: (
    <>
      <path d="M12 3 4.5 6v5.5c0 4.5 3.1 8.3 7.5 9.5 4.4-1.2 7.5-5 7.5-9.5V6L12 3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  // Biểu tượng khu làm việc: mỗi hình một nghĩa (xem bảng ở docs/frontend-redesign.md §6.11).
  shoppingBag: (
    <>
      <path d="M5.5 8.5h13l-.9 10.6a1.5 1.5 0 0 1-1.5 1.4H7.9a1.5 1.5 0 0 1-1.5-1.4L5.5 8.5Z" />
      <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
    </>
  ),
  receipt: (
    <>
      <path d="M6 3.5h12v17l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4v-17Z" />
      <path d="M9 8h6M9 11.5h6M9 15h3.5" />
    </>
  ),
  wallet: (
    <>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3" />
      <path d="M4 7.5v10A1.5 1.5 0 0 0 5.5 19h13a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18.5 8h-12A2.5 2.5 0 0 1 4 7.5Z" />
      <path d="M16.5 13.5h.01" />
    </>
  ),
  banknote: (
    <>
      <rect x="3" y="6.5" width="18" height="11" rx="1.5" />
      <circle cx="12" cy="12" r="2.8" />
      <path d="M6.5 10v.01M17.5 14v.01" />
    </>
  ),
  truck: (
    <>
      <path d="M3 6.5h11v10H3zM14 10h3.5l3.5 3.5v3h-7" />
      <circle cx="7" cy="17.5" r="1.8" />
      <circle cx="17" cy="17.5" r="1.8" />
    </>
  ),
  chart: (
    <>
      <path d="M4 4v16h16" />
      <path d="M8 16v-4M12 16V8M16 16v-6" />
    </>
  ),
  clipboardCheck: (
    <>
      <path d="M9 5H7a1 1 0 0 0-1 1v13.5a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2" />
      <rect x="9" y="3.5" width="6" height="3.5" rx="1" />
      <path d="m9 13.5 2 2 4-4" />
    </>
  ),
  ticket: (
    <>
      <path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7Z" />
      <path d="M14.5 7v2M14.5 11.5v1M14.5 15v2" />
    </>
  ),
  message: (
    <>
      <path d="M4 5.5h16v11H11l-4.5 3.5v-3.5H4v-11Z" />
      <path d="M8 9.5h8M8 12.5h5" />
    </>
  ),
  inbox: (
    <>
      <path d="M4.5 13 7 5.5h10L19.5 13v5.5a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V13Z" />
      <path d="M4.5 13H9a3 3 0 0 0 6 0h4.5" />
    </>
  ),
  tag: (
    <>
      <path d="M3.5 4.5v7.8l8.2 8.2 8.8-8.8-8.2-8.2H4.5a1 1 0 0 0-1 1Z" />
      <circle cx="8" cy="9" r="1.4" />
    </>
  ),
  split: (
    <>
      <path d="M12 20v-6M12 14 6 8V4.5M12 14l6-6V4.5" />
      <path d="m3.5 7 2.5-2.5L8.5 7M15.5 7 18 4.5 20.5 7" />
    </>
  ),
  layers: (
    <>
      <path d="m12 4 8.5 4.5L12 13 3.5 8.5 12 4Z" />
      <path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M7.5 3v4m9-4v4M4 10h16M8 14h2m4 0h2M8 17h2" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  more: (
    <>
      <circle cx="6" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  phone: (
    <path d="M6.5 4h3l1.5 4.5-2 1.5a11 11 0 0 0 5 5l1.5-2L20 14.5v3a2 2 0 0 1-2 2C10 19.5 4.5 14 4.5 6a2 2 0 0 1 2-2Z" />
  ),
  navigate: <path d="M20 4 3.5 11l7 2.5L13 20.5 20 4Z" />,
  arrowRight: <path d="M5 12h14m-6-6 6 6-6 6" />,
  arrowLeft: <path d="M19 12H5m6-6-6 6 6 6" />,
  scrollDown: <path d="M12 4v13m-5-5 5 5 5-5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  logout: <path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10" />,
  edit: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Zm9.5-13.5 4 4" />,
  star: <path d="m12 3.5 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6-4.3-4.2 6-.9L12 3.5Z" />,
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
  bouquet: (
    <>
      <path d="M7.5 11 12 20.5 16.5 11H7.5Z" />
      <path d="M9.5 15h5" />
      <circle cx="12" cy="7.5" r="2.2" />
      <circle cx="8.5" cy="8.8" r="1.8" />
      <circle cx="15.5" cy="8.8" r="1.8" />
    </>
  ),
  flowerBed: (
    <>
      <path d="M3.5 18.5h17l-1.5-4.5H5l-1.5 4.5Z" />
      <path d="M8 14V9.5M12 14V8M16 14V9.5" />
      <circle cx="8" cy="7.5" r="1.5" />
      <circle cx="12" cy="6" r="1.5" />
      <circle cx="16" cy="7.5" r="1.5" />
    </>
  ),
  greenhouse: (
    <>
      <path d="M4 19.5V11a8 8 0 0 1 16 0v8.5H4Z" />
      <path d="M12 3v16.5M4.5 11.5h15M9 19.5V15a3 3 0 0 1 6 0v4.5" />
    </>
  ),
  stamp: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="5.5" strokeDasharray="2 2" />
      <path d="M9.5 12h5M12 9.5v5" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.2-2h6l1.2 2h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-9Z" />
      <circle cx="12" cy="12.8" r="3.2" />
    </>
  ),
  panelLeft: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9 4.5v15" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2" />
      <path d="M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.5h6.4a1.5 1.5 0 0 0 1.5-1.5l.8-12" />
      <path d="M10 11v5.5M14 11v5.5" />
    </>
  ),
  send: <path d="M21 3 10 14m11-11-7 18-4-7-7-4 18-7Z" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
    </>
  ),
  creditCard: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
};

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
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
