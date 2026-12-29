import { definitions } from "./action-definitions.js";
import { bus, getContext } from "./state.js";

export const core = definitions({
 getContext,
 onResult(name,args,result){
   bus.dispatchEvent(new CustomEvent("action",{detail:{name,args,result}}));
 }
});

export function registerActions(actions){
 for(const definition of core) actions.register(definition);
}
