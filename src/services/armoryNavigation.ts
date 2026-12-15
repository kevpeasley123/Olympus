import type { Capability } from "./capabilities";
export type ArmoryPick = import("../types").RequestedSkill & {name:string; program:boolean};
let receiver:((pick:ArmoryPick)=>boolean)|undefined;
export function receiveArmoryPicks(accept:(pick:ArmoryPick)=>boolean){
  receiver=accept;
  return ()=>{if(receiver===accept)receiver=undefined;};
}
export function chooseForChat(pick:ArmoryPick){
  return receiver?.(pick)??false;
}
const listeners=new Set<(item:Capability)=>void>();
export function inspectArmoryCapability(item:Capability){listeners.forEach(listener=>listener(item));}
export function onArmoryInspection(listener:(item:Capability)=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
