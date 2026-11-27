import { handleApi } from '../../lib/core.mjs';

export default (req) => handleApi(req);

export const config = { path: '/api/*' };
