import { CAFE_ANNDATA_SET } from "./actions";

// Loaded plain data only; instances, transport and Promises remain outside Redux.
export default function annDataReducer(state = null, action) {
  return action.type === CAFE_ANNDATA_SET ? action.payload : state;
}
