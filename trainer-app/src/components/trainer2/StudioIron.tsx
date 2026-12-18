export function StudioIron({ workoutName = '' }: { workoutName?: string }) {
  if (/^(?:lower(?:[ -]body)?(?:\s+[a-z0-9])?|legs?(?: day)?)(?:$|\s+[-·–—])/i.test(workoutName.trim())) {
    return <Kettlebell />;
  }
 return <svg aria-hidden="true" focusable="false" viewBox="0 0 320 220">
  <defs>
    <linearGradient id="rim" x2="0" y2="1">
      {['#f1f6db','#839887','#263f38','#0e231e','#061310','#446357'].map((c,i)=><stop key={c} offset={i/5} stopColor={c}/>)}
    </linearGradient>
    <linearGradient id="plate" x2="1" y2="1"><stop stopColor="#718777"/><stop offset=".43" stopColor="#30473f"/><stop offset="1" stopColor="#0a1917"/></linearGradient>
    <linearGradient id="chrome" x2="0" y2="1">{['#111','#edf4dc','#90a18d','#3a5249','#081310','#657f6b'].map((c,i)=><stop key={c} offset={i/5} stopColor={c}/>)}</linearGradient>
  </defs>
  <g transform="translate(160 110) rotate(-29)">
  <rect x="-120" y="-15" width="240" height="30" fill="url(#chrome)"/>
  {Array.from({length:36},(_,i)=><path key={i} d={`M${i*3-55} -13l6 26`} stroke="#172d26" opacity=".55"/>)}
  {[-119,-97,-75,54,76,98].map(x=><g key={x} transform={`translate(${x})`}>
    <path d="M0 -67h22a32 67 0 0 1 0 134H0a32 67 0 0 1 0-134" fill="url(#rim)" stroke="#0b2119"/>
    <ellipse cx="22" rx="32" ry="67" fill="url(#plate)" stroke="#8fa28c"/>
    <ellipse cx="22" rx="26" ry="56" fill="none" stroke="#0c201a" strokeWidth="3"/>
    <ellipse cx="22" rx="12" ry="25" fill="url(#rim)" stroke="#8b9b86"/>
    <ellipse cx="22" rx="8" ry="18" fill="#12281e"/>
    {x===98&&<g fill="#d6f68b" fontSize="14" fontWeight="900" textAnchor="middle"><text x="22" y="-32">45</text><text x="22" y="44">LB</text></g>}
  </g>)}
  <path d="M-45 -14v28" stroke="#081310" strokeWidth="12"/>
  </g>
 </svg>;
}

function Kettlebell() {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 320 220">
    <defs>
      <radialGradient id="bellBody" cx="28%" cy="18%" r="85%">
        <stop stopColor="#a9bba0" />
        <stop offset=".26" stopColor="#516e5e" />
        <stop offset=".65" stopColor="#1a342c" />
        <stop offset=".93" stopColor="#071611" />
        <stop offset="1" stopColor="#385748" />
      </radialGradient>
      <linearGradient id="bellGrip" x2=".25" y2="1">
        <stop stopColor="#e3edcf" />
        <stop offset=".2" stopColor="#849c85" />
        <stop offset=".48" stopColor="#304e42" />
        <stop offset="1" stopColor="#081913" />
      </linearGradient>
    </defs>
    <g transform="translate(182 111) rotate(14)">
      <g fill="none" strokeLinejoin="round">
        <path d="M-41 0 C-78 -81 -58 -90 0 -90 S78 -81 41 0" stroke="#0a2019" strokeWidth="32" />
        <path d="M-43 0 C-80 -83 -60 -92 -2 -92 S76 -83 39 0" stroke="url(#bellGrip)" strokeWidth="25" />
        <path d="M-69 -56 Q-74 -102 -9 -102" stroke="#f1f6db" strokeWidth="2" opacity=".7" />
      </g>
      <path d="M-46 88 C-110 43 -82 -42 0 -42 S110 43 46 88 Q0 96 -46 88Z"
        fill="url(#bellBody)" stroke="#172e24" strokeWidth="2" />
      <circle cy="27" r="40" fill="#122820" stroke="#68816e" strokeWidth="2" />
      <circle cy="27" r="36" fill="none" stroke="#071813" strokeWidth="3" />
      <path d="M-17 12 0 23 17 12 M-17 30 0 41 17 30" fill="none"
        stroke="#d6f68b" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </svg>;
}
