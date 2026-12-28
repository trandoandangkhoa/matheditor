import { wordSamples } from "@/lib/word-samples";
import { Home } from "../home";

/** Read while the site is built: the page itself is plain HTML. */
export default async function Page() {
  return <Home samples={(await wordSamples()).map(({ file, title, about }) => ({ file, title, about }))} />;
}
