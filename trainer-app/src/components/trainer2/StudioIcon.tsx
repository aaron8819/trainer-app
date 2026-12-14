const paths={
 pin:'M6 3h12m-2 0v6l4 5H4l4-5V3m4 11v8',
 pause:'M8 5v14m8-14v14',
 Today:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
 Train:'M2 10v4m4-8v12m12-12v12m4-8v4M6 12h12',
 Progress:'M3 3v18h18M6 15l5-6 4 3 6-8',
 Program:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 5h2m4 0h2',
 arrow:'M4 12h16m-6-6 6 6-6 6',right:'m9 5 7 7-7 7',back:'m15 5-7 7 7 7',
 check:'m4 12 5 5L20 6', close:'M5 5l14 14M19 5 5 19',
 timer:'M9 2h6m-3 4a8 8 0 1 0 .01 0M12 10v4l3 1M18 7l2-2',
 swap:'M3 8h17l-4-4m5 12H4l4 4', history:'M3 5v6h6M3 11a9 9 0 1 1 2 8M12 7v6l4 2',
 note:'M4 4h10M4 4v16h16V10M9 15l1-4 9-9 3 3-9 9Z',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',list:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
 spark:'M12 2c0 7-3 10-10 10 7 0 10 3 10 10 0-7 3-10 10-10-7 0-10-3-10-10Z',
};
export function StudioIcon({name}:{name:keyof typeof paths}){
 return <svg aria-hidden="true" focusable="false" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
