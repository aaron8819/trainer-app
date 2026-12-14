export const denominations = [45,35,25,10,5,2.5,1.25] as const;
export type Rack = { bar: number; plates: number[] };
export const defaultRack: Rack = {bar:45,plates:[45,25,10,5,2.5]};

// Solve for one sleeve in 1.25 lb units. Largest-first alone can miss 35 + 35.
export function platePlan(total:number, rack:Rack) {
  if(!Number.isFinite(total)||total<0||total>9999)return null;
  const choices=denominations.filter(p=>rack.plates.includes(p));
  const target=(total-rack.bar)/2.5;
  const limit=Math.max(0,Math.ceil(target))+(choices[0]??0)/1.25;
  const count=Array<number>(limit+1).fill(Infinity);
  const last=Array<number>(limit+1).fill(0);
  count[0]=0;
  let lower=0,upper=0;
  for(let i=1;i<=limit;i++){
    for(const plate of choices){
      const before=i-plate/1.25;
      if(before>=0&&count[before]+1<count[i]){
        count[i]=count[before]+1;
        last[i]=plate;
      }
    }
    if(!last[i])continue;
    if(i<=target)lower=i;
    if(i>=target){upper=i;break}
  }
  const exact=lower===target;
  const side:number[]=[];
  if(exact)for(let i=target;i>0;i-=last[i]/1.25)side.push(last[i]);
  const nearby=[...new Set([lower,...(upper&&target>0?[upper]:[])].map(i=>rack.bar+i*2.5))]
    .filter(weight=>weight!==total&&weight<=9999);
  return {exact,side,nearby};
}
