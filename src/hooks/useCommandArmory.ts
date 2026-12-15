import { missionCitationObserver } from "../services/sourceActivity";
import { INTAKE_CHANGED, resourceSkills, skillDescriptor } from "../services/resourceIntake";
import { useEffect, useState } from "react";
import { capabilityClient, type CapabilityClient, type CapabilitySnapshot, type MissionSnapshot } from "../services/capabilities";
import fixture from "../services/capabilitiesFixture.json";
import { isTauriRuntime } from "../services/launcher";

/** Polling cadence: fast only while a recorded mission is live. */
export const ARMORY_POLL = { capabilitiesMs: 60_000, liveMissionMs: 2_500, idleMissionMs: 15_000 } as const;

export interface CommandArmory {
  capabilities: CapabilitySnapshot | null;
  capabilitiesError: string | null;
  missions: MissionSnapshot | null;
  /** Browser preview: synthetic capabilities, labelled as such, and no missions. */
  preview: boolean;
  missionsError: string | null;
}

/**
 * The armory and mission projections for Command. The desktop reads the
 * backend; the browser preview shows the synthetic fixture and says so, the
 * same way it labels its example projects. Harnesses inject a client.
 */
export function useCommandArmory(active: boolean, client: CapabilityClient | null = isTauriRuntime() ? capabilityClient : null): CommandArmory {
  const preview = client === null;
  const [missionsError, setMissionsError] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilitySnapshot | null>(preview ? fixture.capabilities as CapabilitySnapshot : null);
  const [capabilitiesError, setError] = useState<string | null>(null);
  const [missions, setMissions] = useState<MissionSnapshot | null>(preview ? fixture.missions.none as MissionSnapshot : null);

  useEffect(() => {
    let live=true, loading=false, edited=false;
    let freshAt=-Infinity;
    const load=async():Promise<CapabilitySnapshot>=>{
      if(client)return client.capabilities();
      const skills=await resourceSkills();
      const base=fixture.capabilities as CapabilitySnapshot;
      return {...base,skills:[...base.skills,...skills.map(skillDescriptor)]};
    };
    // A focus burst can share a pending snapshot. An edit must get a fresh
    // snapshot after the edit, even if the older read finishes successfully.
    const read=async()=>{
      if(!live||loading)return;
      loading=true;
      do {
        edited=false;
        try{
          const value=await load();
          if(live&&!edited){
            freshAt=performance.now();
            setCapabilities(value);setError(null);
          }
        }catch(error){
          if(live&&!edited){freshAt=-Infinity;setError(String(error))}
        }
      }while(live&&edited);
      loading=false;
    };
    const invalidate=()=>{edited=true;void read()};
    const focus=()=>{if(performance.now()-freshAt>=2000)void read()};
    void read();
    window.addEventListener(INTAKE_CHANGED,invalidate);
    const timer=client?window.setInterval(read,ARMORY_POLL.capabilitiesMs):undefined;
    if(client)window.addEventListener("focus",focus);
    return ()=>{
      live=false;
      window.clearInterval(timer);
      window.removeEventListener("focus",focus);
      window.removeEventListener(INTAKE_CHANGED,invalidate);
    };
  }, [client]);

  useEffect(() => {
    if (!client) return;
    let live=true, loading=false, timer:number|undefined;
    const observe=missionCitationObserver();
    const read=async()=>{
      if(!live||loading)return;
      loading=true;
      let running=false;
      try{
        const value=await client.missions();
        if(!live)return;
        observe(value.missions);
        setMissions(value);
        setMissionsError(null);
        running=value.missions.some(mission=>mission.status==="running");
      }catch(error){if(live)setMissionsError(String(error))}
      finally{loading=false}
      const foreground=active&&!document.hidden;
      if(live)timer=window.setTimeout(read,foreground&&running?ARMORY_POLL.liveMissionMs:ARMORY_POLL.idleMissionMs);
    };
    const visibility=()=>{
      if(loading)return;
      window.clearTimeout(timer);
      if(document.hidden)timer=window.setTimeout(read,ARMORY_POLL.idleMissionMs);
      else void read();
    };
    document.addEventListener("visibilitychange",visibility);
    void read();
    return ()=>{
      live=false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange",visibility);
    };
  }, [client, active]);

  return { capabilities, capabilitiesError, missions, preview, missionsError };
}
