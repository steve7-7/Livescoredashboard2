import api from '../../api/espn.js';
import {adapt} from '../lib/adapter.js';
export const handler = adapt(api);
