import api from '../../api/matches/odds.js';
import {adapt} from '../lib/adapter.js';
export const handler = adapt(api);
