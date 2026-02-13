import { collectImageUrls, hostImages, applyHostedUrls } from "../imageHosting";

export async function processImages(results, creators) {
  const { resultsWithUrls, creatorsWithUrls, uniqueUrls } = collectImageUrls(
    results,
    creators,
  );
  const hostedUrlMap = await hostImages(uniqueUrls);
  applyHostedUrls(resultsWithUrls, creatorsWithUrls, hostedUrlMap);

  return { resultsWithUrls, creatorsWithUrls };
}
