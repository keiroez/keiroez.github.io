// Web Worker do testador de regex: avalia fora da thread da página, que pode matá-lo por timeout.
import { evaluate } from './regex-core.js';

self.onmessage = ({ data }) => {
    let result;
    try { result = evaluate(data); } catch (err) { result = { error: String(err?.message || err) }; }
    self.postMessage({ id: data.id, result });
};
