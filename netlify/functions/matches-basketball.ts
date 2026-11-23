import api from '../../api/matches/basketball.js';
import {adapt} from '../lib/adapter.js';
export const handler = adapt(api);
