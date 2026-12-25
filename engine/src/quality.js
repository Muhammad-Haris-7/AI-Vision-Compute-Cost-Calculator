// Video quality per camera role and use case (spec section 10).
export function quality(cat, input) {
  const a = cat.a;
  const rows = [];
  for (const g of input.groups) {
    for (const r of g.roles) {
      const streamW = r.streamWidth ?? a.widths[r.resolution];
      const assumed = r.sceneWidth === null || r.sceneWidth === undefined;
      const scene = assumed ? (a.typicalWidth[r.kind] ?? a.typicalWidth.custom) : r.sceneWidth;
      const floor = a.bitrateFloor[r.resolution][r.codec];
      const bitrate = r.bitrate ?? a.bitrateDefault[r.resolution][r.codec];
      const uses = r.useCases.map((id) => {
        const u = cat.useCaseMap.get(id);
        const w = u.basis === 'detector' ? Math.min(streamW, a.detectorInput) : streamW;
        const px = w / scene;
        let verdict = px >= a.okFactor * u.minPx - 1e-9 ? 'OK' : px >= u.minPx - 1e-9 ? 'Marginal' : 'Not enough';
        const viewLimited = u.face && (r.view === 'above' || r.view === 'unknown');
        if (viewLimited && verdict === 'OK') verdict = 'Marginal';
        // spec 10.3 rule 3: what would make this verdict OK
        const fixes = [];
        const need = a.okFactor * u.minPx;
        if (px < need - 1e-9) {
          fixes.push(`scene width ${Math.floor((w / need) * 10) / 10} m or less`);
          const better = Object.entries(a.widths).find(([, x]) => x > streamW && (u.basis === 'detector' ? Math.min(x, a.detectorInput) : x) / scene >= need - 1e-9);
          if (better) fixes.push(`a ${better[0]} stream`);
          else if (u.basis === 'detector' && streamW > a.detectorInput) fixes.push('a detector with a larger input');
        }
        if (viewLimited) fixes.push('a camera facing people or from the side');
        const grade = (x) => (x >= need - 1e-9 ? 'OK' : x >= u.minPx - 1e-9 ? 'Marginal' : 'Not enough');
        return {
          fixes,
          ifWider: assumed && grade(w / (scene * 2)) !== verdict ? { width: scene * 2, verdict: grade(w / (scene * 2)) } : null,
          useCase: id, name: u.name, pxPerM: px, min: u.minPx, verdict, viewLimited,
          range: assumed ? { low: w / (scene * 2), high: w / (scene / 2) } : null,
          facePx: px * a.faceWidth, personPx: px * a.personHeight,
        };
      });
      rows.push({
        group: g.name, role: r.name, sceneWidth: scene, assumedWidth: assumed, view: r.view,
        bitrate, floor, belowFloor: bitrate < floor - 1e-9, uses,
      });
    }
  }
  return rows;
}

export const VERDICT_RANK = { OK: 0, Marginal: 1, 'Not enough': 2 };

/** True when any verdict is worse in `after` than in `before` (spec 11.3 rule 8). */
export function qualityWorse(before, after) {
  for (let i = 0; i < before.length; i++) {
    for (let j = 0; j < before[i].uses.length; j++) {
      const a = before[i].uses[j];
      const b = after[i].uses[j];
      if (VERDICT_RANK[b.verdict] > VERDICT_RANK[a.verdict]) return `${before[i].role}: ${a.name} would go from ${a.verdict} to ${b.verdict}`;
    }
  }
  return null;
}
