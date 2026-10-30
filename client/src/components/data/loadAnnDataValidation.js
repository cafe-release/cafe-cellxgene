import { AnnData } from "../../lib/anndataWeb";
import { createCafeAdapter } from "../../lib/anndataWeb/adapters/cafe";
import cafeStore from "../../lib/cafeStore";
import { setCafeAnnData } from "../../reducers/actions";

// One integration example; application-specific choices stay outside AnnData.
export async function loadValidation({ adapter = createCafeAdapter() } = {}) {
  const adata = new AnnData({
    adapter,
    onChange: (data) => cafeStore.dispatch(setCafeAnnData(data)),
  });
  await adata.initialize();
  const column =
    ["cell_type", "clusters", "clusters_coarse"].find((key) => adata.schema.obs.includes(key)) ||
    adata.schema.obs[0];
  const trajectoryName = adata.schema.trajectories.includes("ref")
    ? "ref"
    : adata.schema.trajectories[0];
  if (!column || !trajectoryName)
    throw new Error("Validation requires an obs annotation and a stored trajectory");
  const [annotation, trajectory] = await Promise.all([
    adata.obs[column],
    adata.uns.get(["cafe", "trajectory_history_dict", trajectoryName]),
  ]);
  return { adata, annotation, column, trajectoryName, trajectory };
}
