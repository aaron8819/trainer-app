import {expect,it} from 'vitest';
import {defaultRack,platePlan} from './plate-math';

it('includes the bar once and preserves matching pairs',()=>{
  expect(platePlan(155,defaultRack)?.side).toEqual([45,10]);
  expect(platePlan(45,defaultRack)).toMatchObject({exact:true,side:[]});
  expect(platePlan(155,{bar:35,plates:[45,10,5]})?.side).toEqual([45,10,5]);
});
it('offers nearest totals without silently rounding',()=>{
  expect(platePlan(157.5,defaultRack)).toMatchObject({exact:false,nearby:[155,160]});
  expect(platePlan(157.5,{...defaultRack,plates:[45,10,1.25]})?.side).toEqual([45,10,1.25]);
  expect(platePlan(10,defaultRack)?.nearby).toEqual([45]);
  expect(platePlan(100,{bar:35,plates:[]})?.nearby).toEqual([35]);
  expect(platePlan(NaN,defaultRack)).toBeNull();
});
it('uses the fewest available plates even when largest first cannot make the total',()=>{
  expect(platePlan(185,{bar:45,plates:[45,35]})?.side).toEqual([35,35]);
});
