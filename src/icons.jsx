import React from 'react'

export function HierarchyIcon({ topParent }) {
  return topParent ? (
    <svg className="group-icon" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="5" y="0.5" width="6.5" height="6.5" rx="1" fill="#ffb721" />
      <rect x="1" y="8.5" width="6.5" height="6.5" rx="1" fill="#16bfff" />
      <rect x="9" y="8.5" width="6.5" height="6.5" rx="1" fill="#ff57ca" />
    </svg>
  ) : (
    <svg
      className="mesh-icon"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="7" />
      <ellipse cx="8" cy="8" rx="3" ry="7" />
      <path d="M2 4.5Q8 6.2 14 4.5M1 8H15M2 11.5Q8 9.8 14 11.5" />
    </svg>
  )
}

export function Cube({ color = '#ffafc0', logo = false }) {
  return (
    <svg viewBox="0 0 32 34" aria-hidden="true" fill={color}>
      <path d="M16 1 30 8.5 30 25 16 33 2 25 2 8.5Z" />
      <path d="M2 8.5 16 16 30 8.5 16 1Z" fill="#fff" opacity=".32" />
      <path d="M16 16V33L30 25V8.5Z" fill="#170626" opacity=".28" />
      {logo && (
        <path
          d="M2 8.5 16 16 30 8.5M16 16V33M9 12.25V20L2 16M9 4.75 23 12.25V20L30 16"
          stroke="#19191e"
          strokeWidth="1.8"
          fill="none"
        />
      )}
    </svg>
  )
}

function CheckerCube() {
  return (
    <svg viewBox="0 0 32 34" aria-hidden="true">
      <defs>
        <pattern
          id="bitChecks"
          width="2"
          height="2"
          patternUnits="userSpaceOnUse"
        >
          <rect width="2" height="2" fill="#fff" />
          <path d="M0 0h1v1H0z M1 1h1v1H1z" fill="#101117" />
        </pattern>
      </defs>
      <g fill="url(#bitChecks)">
        <rect
          width="4"
          height="4"
          transform="matrix(3.5 1.875 -3.5 1.875 16 1)"
        />
        <rect
          width="4"
          height="4"
          transform="matrix(3.5 1.875 0 4.125 2 8.5)"
        />
        <rect
          width="4"
          height="4"
          transform="matrix(3.5 -1.875 0 4.125 16 16)"
        />
      </g>
      <path d="M16 16V33L30 25V8.5Z" fill="#170626" opacity=".32" />
    </svg>
  )
}
export function Sprite({ index, color, checked }) {
  if (index === 13)
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" shapeRendering="crispEdges">
        <path
          fill="#924c37"
          d="M2 19h2v-2h2v-2h2v-2h2v-2h2V9h4v4h-2v2h-2v2h-2v2H8v2H6v2H2Z"
        />
        <path
          fill="#ffc875"
          d="M2 19h2v-2h2v-2h2v-2h2v-2h2V9h2v3h-2v2h-2v2H8v2H6v2H4v2H2Z"
        />
        <path
          fill="#6481a8"
          d="M5 6h2V4h2V2h4v2h2v2h2v2h2v2h2v2h2v3h-2v2h-2v2h-3v-2h-2v-2h-2v-2h-2v-2H8V9H5Z"
        />
        <path
          fill="#daeeff"
          d="M5 6h2V4h2V2h4v2h2v2h2v2h2v2h2v2h-4v-2h-2V8h-2V6h-2V5H9v2H7v2H5Z"
        />
        <path
          fill="#ffc876"
          d="M9 10h2V8h2V6h2v2h-2v2h-2v2H9Zm6 5h2v-2h2v-2h2v2h-2v2h-2v2h-2Z"
        />
        <path fill="#ffafc3" d="M13 10h3v3h-3Z" />
      </svg>
    )
  if (index === 12)
    return (
      <svg viewBox="0 0 32 34" aria-hidden="true">
        <rect
          x="3"
          y="4"
          width="26"
          height="26"
          rx="3"
          stroke="#9eeaff"
          strokeWidth="2.2"
          strokeDasharray="4 2"
          fill="#70d9ff22"
        />
        <path d="M8 13 16 9 24 13 16 17Z" fill="#c4f6ff" />
        <path d="M8 13 16 17V26L8 22Z" fill="#66caec" />
        <path d="M16 17 24 13V22L16 26Z" fill="#4285af" />
      </svg>
    )
  if (index === 11)
    return (
      <svg viewBox="0 0 32 34" aria-hidden="true">
        <path d="M3 10 16 3 29 10V24L16 31 3 24Z" fill="#3a857c" />
        <path d="M3 10 16 3 29 10 16 17Z" fill="#9ff6da" />
        <path d="M3 10 16 17V31L3 24Z" fill="#54cbb6" />
        <path
          d="M3 10 16 3 29 10V24L16 31 3 24ZM3 10 16 17 29 10M16 17V31"
          fill="none"
          stroke="#d6fff4"
          strokeWidth="1.6"
          strokeDasharray="4 2"
        />
        <path d="M0 7H6V13H0ZM26 21H32V27H26Z" fill="#ffdf8d" />
      </svg>
    )
  if (index === 10)
    return (
      <svg viewBox="0 0 32 34" aria-hidden="true">
        <path fill="#52939b" d="M3 8h26v18l-6 5H9l-6-5Z" />
        <path fill="#8de0d6" d="M9 12h14v19H9Z" />
        <path fill="#c6fff3" d="M9 3h14l6 5-6 5H9L3 8Z" />
        <path fill="#37828a" d="M12 6h8l3 2-3 2h-8L9 8Z" />
        <path fill="#e1fff6" d="M10 14h3v16h-3Z" />
      </svg>
    )
  if (index === 9)
    return (
      <svg viewBox="0 0 32 34" aria-hidden="true">
        <path fill="#ffdaaf" d="M9 2 30 23 16 31Z" />
        <path fill="#dd895c" d="M9 2 16 31 2 23Z" />
        <path
          stroke="#fff1d7"
          strokeWidth="1.5"
          fill="none"
          d="M2 23 9 2 30 23 M12 15 20 13"
        />
        <path stroke="#803f37" strokeWidth="1" d="M9 2 16 31" />
      </svg>
    )
  if (index === 8)
    return (
      <svg viewBox="0 0 32 34" aria-hidden="true">
        <path fill="#fff0d0" d="M2 8 16 1 30 23 16 31Z" />
        <path fill="#e69b6b" d="M2 8 16 31 2 24Z" />
        <path fill="#ffc594" d="M2 8 16 1 30 23 16 31Z" />
        <path
          stroke="#fff1d7"
          strokeWidth="1.6"
          fill="none"
          d="M3 8 16 1 29 22M9 18 22 11"
        />
        <path stroke="#623932" strokeWidth="1.1" d="M2 8 16 31" />
      </svg>
    )
  if (!index) return checked ? <CheckerCube /> : <Cube color={color} />
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" shapeRendering="crispEdges">
      {
        [
          null,
          <g>
            <path
              fill="#824935"
              d="M2 19H4V17H6V15H8V13H10V11H12V9H14V7H16V5H18V3H21V6H19V8H17V10H15V12H13V14H11V16H9V18H7V20H5V22H2Z"
            />
            <path
              fill="#ffbe63"
              d="M2 19H4V17H6V15H8V13H10V11H12V9H14V7H16V5H18V3H20V5H18V7H16V9H14V11H12V13H10V15H8V17H6V19H4V21H2Z"
            />
            <path
              fill="#7296ba"
              d="M4 3H14V5H17V8H20V11H22V20H20V16H18V13H16V11H14V9H12V7H9V5H4Z"
            />
            <path
              fill="#e0f1ff"
              d="M4 2H14V4H17V7H20V10H22V16H20V12H18V10H16V8H14V6H11V4H4Z"
            />
          </g>,
          <g>
            <path
              fill="#ffa350"
              d="M8 14V11H10V9H12V7H14V5H16V3H18V1H22V5H20V7H18V9H16V11H14V13H12V15Z"
            />
            <path
              fill="#ffe18c"
              d="M9 11H11V9H13V7H15V5H17V3H19V1H21V3H19V5H17V7H15V9H13V11H11V13H9Z"
            />
            <path fill="#afbdd9" d="M6 13H8V10H11V12H13V14H15V16H12V18H6Z" />
            <path
              fill="#f47a9c"
              d="M1 21H3V18H4V15H6V13H10V15H12V19H10V21H8V22H1Z"
            />
            <path fill="#ffd3dc" d="M3 19H4V15H6V13H9V15H7V18H5V20H3Z" />
          </g>,
          <g>
            <path
              fill="#d1e6f5"
              d="M2 22V16H4V14H6V12H8V10H10V8H13V11H16V14H14V16H12V18H10V20H8V21H4V22Z"
            />
            <path fill="#69cddf" d="M4 19V17H6V15H8V13H12V15H10V17H8V19Z" />
            <path
              fill="#a58ada"
              d="M8 6H11V8H13V6H15V4H17V2H21V4H23V8H21V10H19V12H17V14H19V17H16V15H14V13H12V11H10V9H8Z"
            />
            <path
              fill="#e3ceff"
              d="M13 8H15V6H17V4H19V2H21V5H19V7H17V9H15V11H13Z"
            />
          </g>,
          <g>
            <path
              fill="#a1a9bb"
              d="M4 2V21H6V19H8V17H10V19H12V22H16V19H14V16H21V14H19V12H16V10H13V8H10V6H7V4Z"
            />
            <path
              fill="white"
              d="M4 2V19H6V17H8V15H11V17H13V20H15V18H14V15H12V13H19V12H16V10H13V8H10V6H7V4H6V2Z"
            />
          </g>,
          <g fill="#7bcafa">
            <path d="M11 1H13V3H15V5H17V7H13V11H17V7H19V9H21V11H23V13H21V15H19V17H17V13H13V17H17V19H15V21H13V23H11V21H9V19H7V17H11V13H7V17H5V15H3V13H1V11H3V9H5V7H7V11H11V7H7V5H9V3H11Z" />
            <path fill="#e4fbff" d="M11 11H13V13H11Z" />
          </g>,
          <g fill="#bb9bfa">
            <path d="M2 4H5V7H7V5H10V3H16V5H19V7H21V10H18V8H15V6H10V8H8V10H11V13H2Z" />
            <path
              fill="#dfc6ff"
              d="M22 20H19V17H17V19H14V21H8V19H5V17H3V14H6V16H9V18H14V16H16V14H13V11H22Z"
            />
          </g>,
          <g fill="#fbc564">
            <path
              fillRule="evenodd"
              d="M8 4H16V6H18V8H20V16H18V18H16V20H8V18H6V16H4V8H6V6H8ZM8 8V10H6V14H8V16H10V18H14V16H16V14H18V10H16V8H14V6H10V8Z"
            />
            <path d="M11 1H13V8H11ZM11 16H13V23H11ZM1 11H8V13H1ZM16 11H23V13H16Z" />
            <path fill="#fff0bc" d="M10 10H14V14H10Z" />
          </g>,
        ][index]
      }
    </svg>
  )
}
