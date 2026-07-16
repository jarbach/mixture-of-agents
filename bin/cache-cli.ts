#!/usr/bin/env ts-node

/**
 * MoA Cache CLI Tool
 * 
 * Manage MoA response cache: stats, clear, prune, inspect
 */

import { MoACache } from '../src/cache';

function showHelp() {
  console.log(`
MoA Cache CLI - Manage Mixture-of-Agents Response Cache

Usage:
  npx ts-node bin/cache-cli.ts <command> [options]

Commands:
  stats     Show cache statistics
  clear     Clear all cache entries
  prune     Remove expired entries
  inspect   Show recent cache entries
  help      Show this help message

Options:
  --cache-path <path>    Custom cache file path (default: /workspace/logs/moa-cache.json)
  --json                 Output in JSON format

Examples:
  npx ts-node bin/cache-cli.ts stats
  npx ts-node bin/cache-cli.ts clear --cache-path ./custom-cache.json
  npx ts-node bin/cache-cli.ts inspect --json
`);
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

async function showStats(cachePath: string, jsonOutput: boolean) {
  const cache = new MoACache({ cachePath });
  const stats = cache.getStats();
  
  if (jsonOutput) {
    console.log(JSON.stringify(stats, null, 2));
  } else {
    console.log('MoA Cache Statistics');
    console.log('═'.repeat(40));
    console.log(`Cache File: ${cachePath}`);
    console.log(`Entries: ${stats.size}`);
    console.log(`Disk Size: ${formatBytes(stats.diskSizeBytes)}`);
    console.log(`\nPerformance:`);
    console.log(`  Hits: ${stats.hits}`);
    console.log(`  Misses: ${stats.misses}`);
    console.log(`  Hit Rate: ${(stats.hitRate * 100).toFixed(1)}%`);
    console.log(`\nMaintenance:`);
    console.log(`  Expired Entries: ${stats.expiredEntries}`);
    console.log(`  Prune Recommended: ${stats.expiredEntries > 0 ? 'Yes' : 'No'}`);
  }
}

async function clearCache(cachePath: string, jsonOutput: boolean) {
  const cache = new MoACache({ cachePath });
  cache.clear();
  
  if (jsonOutput) {
    console.log(JSON.stringify({ status: 'cleared', path: cachePath }));
  } else {
    console.log(`✅ Cache cleared: ${cachePath}`);
  }
}

async function pruneCache(cachePath: string, jsonOutput: boolean) {
  const cache = new MoACache({ cachePath });
  const removed = cache.pruneExpired();
  
  if (jsonOutput) {
    console.log(JSON.stringify({ status: 'pruned', removed, path: cachePath }));
  } else {
    console.log(`🧹 Pruned ${removed} expired entries from cache`);
  }
}

async function inspectCache(cachePath: string, jsonOutput: boolean) {
  const fs = require('fs');
  
  if (!fs.existsSync(cachePath)) {
    if (jsonOutput) {
      console.log(JSON.stringify({ error: 'Cache file not found' }));
    } else {
      console.log('ℹ️ Cache file does not exist yet');
    }
    return;
  }
  
  try {
    const data = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
    const entries = Array.isArray(data) ? data : [];
    
    if (entries.length === 0) {
      if (jsonOutput) {
        console.log(JSON.stringify({ entries: [] }));
      } else {
        console.log('ℹ️ Cache is empty');
      }
      return;
    }
    
    // Show last 10 entries
    const recent = entries.slice(-10).reverse();
    
    if (jsonOutput) {
      console.log(JSON.stringify({ total: entries.length, showing: recent.length, entries: recent }, null, 2));
    } else {
      console.log(`MoA Cache Entries (${entries.length} total, showing last ${recent.length})\n`);
      
      recent.forEach((entry: any, i: number) => {
        const date = new Date(entry.cachedAt).toLocaleString();
        const ttlHours = (entry.ttlMs / (1000 * 60 * 60)).toFixed(0);
        const contentPreview = entry.content.substring(0, 80).replace(/\n/g, ' ');
        
        console.log(`${i + 1}. Cached: ${date} (TTL: ${ttlHours}h)`);
        console.log(`   Content: ${contentPreview}...`);
        console.log(`   Accesses: ${entry.accessCount}, Last: ${new Date(entry.lastAccessed).toLocaleString()}`);
        console.log();
      });
    }
  } catch (error) {
    const err = error instanceof Error ? error.message : 'Unknown error';
    if (jsonOutput) {
      console.log(JSON.stringify({ error: `Failed to read cache: ${err}` }));
    } else {
      console.error(`❌ Failed to read cache: ${err}`);
    }
  }
}

// Parse command line arguments
const args = process.argv.slice(2);
const command = args[0];
const cachePathArg = args.find(arg => arg === '--cache-path');
const cachePathIndex = cachePathArg ? args.indexOf(cachePathArg) : -1;
const cachePath = cachePathIndex > -1 && args[cachePathIndex + 1] 
  ? args[cachePathIndex + 1] 
  : '/workspace/logs/moa-cache.json';
const jsonOutput = args.includes('--json');

// Execute command
switch (command) {
  case 'stats':
    showStats(cachePath, jsonOutput);
    break;
    
  case 'clear':
    clearCache(cachePath, jsonOutput);
    break;
    
  case 'prune':
    pruneCache(cachePath, jsonOutput);
    break;
    
  case 'inspect':
    inspectCache(cachePath, jsonOutput);
    break;
    
  case 'help':
  default:
    showHelp();
    break;
}
