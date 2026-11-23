import api from '../../api/highlights/latest.js';
import {adapt} from '../lib/adapter.js';
export const handler = adapt(api);
