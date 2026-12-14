export function StudioIron(){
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
