// One entry point for importing a bill text from either chamber.
// Sénat UIDs and senat.fr URLs go to connectors/senat.mjs; everything else to the
// Assemblée nationale connector (connectors/an.mjs), which reports its own input errors.
import { fetchAnText } from "./an.mjs";
import { fetchSenatText, isSenatInput } from "./senat.mjs";

/** Source ids in the sources table, by chamber. */
export const SOURCE_OF_CHAMBER = { AN: "an-opendata", SN: "senat" };

/** Fetch a bill text; returns the text and the id of the source it came from. */
export async function fetchBillText(input) {
  if (isSenatInput(input)) return { text: await fetchSenatText(input), sourceId: SOURCE_OF_CHAMBER.SN };
  return { text: { chamber: "AN", ...(await fetchAnText(input)) }, sourceId: SOURCE_OF_CHAMBER.AN };
}
