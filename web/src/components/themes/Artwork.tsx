import {themes} from "@/lib/site-themes";
import type {CSSProperties} from "react";
export function colors(month:number|null) {
  const t=month?themes[month-1]:null;
  return {"--paper-season":t?.paper??"#fff","--glow":t?.glow??"#f1f5dc","--accent-season":t?.accent??"#d3db52","--detail":t?.detail??"#304404","--ink-season":month===10?"#fffae4":"#304404"} as CSSProperties;
}
const details=[
  <g key="sun"><path d="M40 2v9m0 58v9M2 40h9m58 0h9M13 13l7 7m40 40 7 7M13 67l7-7m40-40 7-7" strokeWidth="5"/><circle cx="40" cy="40" r="22"/><path d="M31 35v2m18-2v2m-16 8q7 9 14 0" fill="none"/></g>,
  <path key="heart" d="M40 71 11 42C-9 19 22-4 40 21 58-4 89 19 69 42Z"/>,
  <g key="holi"><path d="m40 2 6 20 21-11-8 21 19 7-18 9 8 20-22-9-7 19-7-20-21 9 10-18-19-9 19-8-8-21 20 11Z"/><circle cx="40" cy="40" r="12" fill="var(--detail)"/></g>,
  <g key="mango"><path d="M43 17Q77 18 62 55 50 81 17 68 4 62 20 47 21 18 43 17Z"/><path d="M43 17Q15 19 13 3 35 1 43 17Z" fill="var(--detail)"/></g>,
  <g key="sunset"><circle cx="40" cy="35" r="27"/><path d="M4 44h72M11 52h58M18 60h44M30 68h20" strokeWidth="5"/></g>,
  <g key="rain"><path d="M40 5v57q0 16 13 6" strokeWidth="5" fill="none"/><path d="M5 43C5 3 75 3 75 43Q63 33 52 43 40 33 28 43 17 33 5 43Z"/></g>,
  <g key="boat"><path d="M4 39 40 10l36 29-16 25H20Z"/><path d="m4 39 36 11 36-11M40 10v40" fill="none"/></g>,
  <g key="flower">{[0,60,120,180,240,300].map(a=><ellipse key={a} transform={`rotate(${a} 40 40)`} cx="40" cy="19" rx="12" ry="16"/>)}<circle cx="40" cy="40" r="13" fill="#ffdc56"/></g>,
  <g key="art"><path d="m25 12 4 15Q-6 50 26 70h28Q86 50 51 27l4-15Z"/><path d="M20 12h40M13 44h54M18 54l10-6 12 8 12-8 10 6" fill="none"/></g>,
  <g key="lantern"><path d="M40 3 66 19 59 54H21l-7-35Z"/><path d="M14 19h52M22 54l-3 18m42 0-3-18M40 54v22M30 54v14m20 0V54M35 19l-5 35m15-35 5 35" fill="none"/></g>,
  <path key="leaf" d="m39 77 1-22-22 5 5-8L4 34l12 2 1-15 15 12L40 3l8 30 15-12 1 15 12-2-19 18 5 8-22-5Z"/>,
  <g key="gift"><path d="M11 30h58v40H11ZM6 22h68v15H6Z"/><path d="M40 24C1 22 26-13 40 24 54-13 79 22 40 24Z" fill="#ffc657"/><path d="M40 23v46" stroke="#ffd77c" strokeWidth="9"/></g>
];
export function Charm({month}:{month:number}) {
  return <svg aria-hidden="true" viewBox="0 0 80 80" className="mg-charm" fill="var(--accent-season)" stroke="var(--detail)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">{details[month-1]}</svg>;
}
