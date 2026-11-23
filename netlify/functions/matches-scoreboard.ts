import api from '../../api/matches/scoreboard.js';
import {adapt} from '../lib/adapter.js';
export const handler = adapt(api);
