import { startApiServer } from './api/server.js';
import { startPublicServer } from './public-web/server.js';
import { startAdminServer } from './admin-web/server.js';

const API_PORT = Number(process.env.API_PORT || 7300);
const PUBLIC_PORT = Number(process.env.PUBLIC_PORT || 7100);
const ADMIN_PORT = Number(process.env.ADMIN_PORT || 7200);

console.log('\n=========================================');
console.log('   LINK ME — Multi-Business Platform');
console.log('=========================================');

startApiServer(API_PORT);
startPublicServer(PUBLIC_PORT);
startAdminServer(ADMIN_PORT);

console.log('-----------------------------------------');
console.log(`  Public Link Site : http://localhost:${PUBLIC_PORT}`);
console.log(`  Demo Bisnis 1    : http://localhost:${PUBLIC_PORT}/kopi-senja`);
console.log(`  Demo Bisnis 2    : http://localhost:${PUBLIC_PORT}/aura-studio`);
console.log(`  Demo Bisnis 3    : http://localhost:${PUBLIC_PORT}/lumina-skin`);
console.log(`  Admin Studio     : http://localhost:${ADMIN_PORT} (login: admin / admin123)`);
console.log('=========================================\n');
