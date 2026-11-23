import api from '../../api/leaders/index.js';
import {adapt} from '../lib/adapter.js';
export const handler = adapt(api);
