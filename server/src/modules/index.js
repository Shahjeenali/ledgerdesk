/**
 * MODULE REGISTRY
 * Each service of the platform is one entry here. app.js mounts every
 * 'active' module's router at /api/m/<id> and exposes the list at GET /api/modules,
 * which the React sidebar reads. To add a service: create a folder in
 * src/modules/<name>/ exporting a router, then add one entry below.
 * Nothing in the core needs to change.
 */
const modules = [
  {
    id: 'gst-reconciliation',
    name: 'GST Reconciliation',
    description: 'Match purchase register against GSTR-2B and review the differences.',
    status: 'active',
    router: require('./gstReconciliation'),
  },
  // { id: 'bank-categorizer', name: 'Bank Statement Categorizer', description: '...', status: 'active', router: require('./bankCategorizer') },
  // { id: 'document-chase', name: 'Document Chase Tracker', description: '...', status: 'active', router: require('./documentChase') },
  {
    id: 'notice-reader',
    name: 'Notice Reader',
    description: 'Summarize tax/GST notices and draft reply outlines.',
    status: 'coming-soon',
  },
];

module.exports = modules;
