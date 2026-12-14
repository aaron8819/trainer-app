import styles from './PlateGuide.module.css';
import { useState } from 'react';
import { denominations, platePlan, type Rack } from './plate-math';

const colors=['#bce971','#92d1b1','#94c6dc','#f1c472','#e99985','#d5bcf1','#ecece0'];

export function PlateGuide({weight,rack,onApply}:{
  weight:string; rack:Rack; onApply:(weight:number,rack:Rack)=>void
}){
  const [total,setTotal]=useState(weight);
  const [equipment,configure]=useState(rack);
  const result=total!==''?platePlan(Number(total),equipment):null;
  const groups=denominations.map((plate,i)=>({
    plate,i,count:result?.side.filter(v=>v===plate).length??0,
  })).filter(g=>g.count);
  return <div className={styles.plateGuide}>
    <div className={styles.barArt}>
      <label>Bar included · {equipment.bar} lb</label>
      <div className={styles.sleeve} aria-hidden="true">
        <i className={styles.steel}/><i className={styles.collar}/>
        {groups.map(({plate,i,count})=><div key={plate} style={{
          backgroundColor:colors[i],height:108-i*10,
        }}><strong>{plate}</strong>{count>1&&<span>×{count}</span>}</div>)}
      </div>
      <strong aria-live="polite">{result?.exact?
        result.side.length?((Number(total)-equipment.bar)/2)+' lb per side':'Empty bar':
        'No exact combination'}</strong>
    </div>
    {result?.exact&&groups.length>0&&<div className={styles.plateList}>
      {groups.map(({plate,i,count})=><div key={plate}>
        <i style={{background:colors[i]}}/>{count} × {plate} lb
      </div>)}
    </div>}
    <div className={styles.plateFields}>
      <label>Total · lb<input aria-label="Total weight" type="number" inputMode="decimal" value={total}
        min="0" max="9999" step="any" onChange={e=>setTotal(e.target.value)}/></label>
      <label>Bar · lb<select aria-label="Bar weight" value={equipment.bar} onChange={e=>
        configure({...equipment,bar:Number(e.target.value)})}>
        {[45,35,25,20,15].map(v=><option key={v}>{v}</option>)}
      </select></label>
    </div>
    {result&&!result.exact&&<div className={styles.nearby}><p>Available totals</p>
      {result.nearby.map(v=><button type="button" key={v} onClick={()=>setTotal(String(v))}>{v} lb</button>)}
    </div>}
    <label>Available plates · lb</label>
    <div className={styles.rack}>{denominations.map(p=>{
      const used=equipment.plates.includes(p);
      return <button type="button" key={p} aria-pressed={used} onClick={()=>configure({...equipment,
        plates:used?equipment.plates.filter(v=>v!==p):[...equipment.plates,p],
      })}>{p}</button>;
    })}</div>
    <small>Assumes matching pairs, with no collar weight. Applying keeps this rack until you leave the workout.</small>
    <button type="button" className={styles.primary} disabled={!result?.exact}
      onClick={()=>onApply(Number(total),equipment)}>Use {result?.exact?total+' lb':'weight'}</button>
  </div>
}
