import api from '../../api/matches/trending.js';
import {adapt} from '../lib/adapter.js';
export const handler = adapt(api);
