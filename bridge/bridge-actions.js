// All four actions are public, read-only timezone calculations.
// This bridge uses independent defaults and never reads the visitor's page state.
import { definitions } from "../action-definitions.js";
export function registerActions(actions){
 for(const definition of definitions({shared:true})) actions.register(definition);
}
