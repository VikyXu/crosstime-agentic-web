export const state = {
  cities:["San Francisco","London","Dubai","Tokyo"],
  date:"",
  duration:60,
  work_start:9,
  work_end:18,
  selected_utc:null,
  preset:"launch"
};
export const bus = new EventTarget();
export function getContext(){return {cities:[...state.cities],date:state.date,duration:state.duration,work_start:state.work_start,work_end:state.work_end,selected_utc:state.selected_utc};}
