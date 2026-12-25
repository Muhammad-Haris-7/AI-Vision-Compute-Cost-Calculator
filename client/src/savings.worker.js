// The savings search runs beside the screen so typing stays smooth.
import { savingsFor } from '../../engine/src/index.js';

self.onmessage = ({ data }) => {
  try {
    const results = data.options.map((o) => savingsFor(data.inputs, data.catalog, o, { view: data.view }));
    self.postMessage({ results });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
