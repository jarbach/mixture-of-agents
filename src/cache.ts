/**
 * Response Caching for MoA Deliberations
 * 
 * Caches prompts and responses to avoid redundant model calls.
 * Supports TTL-based expiration and LRU eviction.
 */

import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';

/**
 * Cache entry with metadata
 */
export interface CacheEntry {
  /** Hash of the prompt + config */
  key: string;
  
  /** Cached response content */
  content: string;
  
  /** Timestamp when cached */
  cachedAt: string;
  
  /** Time-to-live in milliseconds */
  ttlMs: number;
  
  /** Access count (for LRU) */
  accessCount: number;
  
  /** Last accessed timestamp */
  lastAccessed: string;
}

/**
 * Cache statistics
 */
export interface CacheStats {
  /** Total entries in cache */
  size: number;
  
  /** Number of cache hits */
  hits: number;
  
  /** Number of cache misses */
  misses: number;
  
  /** Hit rate (0.0 - 1.0) */
  hitRate: number;
  
  /** Total disk size in bytes */
  diskSizeBytes: number;
  
  /** Number of expired entries */
  expiredEntries: number;
}

/**
 * Cache configuration
 */
export interface CacheConfig {
  /** Cache file path (default: /workspace/logs/moa-cache.json) */
  cachePath?: string;
  
  /** Default TTL in hours (default: 24) */
  defaultTtlHours?: number;
  
  /** Maximum cache entries (default: 1000) */
  maxEntries?: number;
  
  /** Enable/disable caching (default: true) */
  enabled?: boolean;
}

/**
 * MoA Response Cache
 */
export class MoACache {
  private cachePath: string;
  private defaultTtlMs: number;
  private maxEntries: number;
  private enabled: boolean;
  private cache: Map<string, CacheEntry> = new Map();
  private hits: number = 0;
  private misses: number = 0;

  constructor(config: CacheConfig = {}) {
    this.cachePath = config.cachePath || '/workspace/logs/moa-cache.json';
    this.defaultTtlMs = (config.defaultTtlHours || 24) * 60 * 60 * 1000;
    this.maxEntries = config.maxEntries || 1000;
    this.enabled = config.enabled !== false;
    
    // Load existing cache
    if (this.enabled) {
      this.loadCache();
    }
  }

  /**
   * Generate cache key from prompt and config
   */
  private generateKey(prompt: string, models: string[]): string {
    const data = JSON.stringify({ prompt, models: models.sort() });
    return createHash('sha256').update(data).digest('hex');
  }

  /**
   * Check if cache has valid entry for key
   */
  has(prompt: string, models: string[]): boolean {
    if (!this.enabled) return false;
    
    const key = this.generateKey(prompt, models);
    const entry = this.cache.get(key);
    
    if (!entry) return false;
    
    // Check expiration
    const cachedAt = new Date(entry.cachedAt).getTime();
    const now = Date.now();
    const age = now - cachedAt;
    
    if (age > entry.ttlMs) {
      // Expired - remove
      this.cache.delete(key);
      return false;
    }
    
    return true;
  }

  /**
   * Get cached response
   */
  get(prompt: string, models: string[]): string | null {
    if (!this.enabled) return null;
    
    const key = this.generateKey(prompt, models);
    const entry = this.cache.get(key);
    
    if (!entry) {
      this.misses++;
      return null;
    }
    
    // Check expiration
    const cachedAt = new Date(entry.cachedAt).getTime();
    const now = Date.now();
    const age = now - cachedAt;
    
    if (age > entry.ttlMs) {
      this.cache.delete(key);
      this.misses++;
      return null;
    }
    
    // Update access metadata
    entry.accessCount++;
    entry.lastAccessed = new Date().toISOString();
    this.hits++;
    
    return entry.content;
  }

  /**
   * Cache a response
   */
  set(prompt: string, models: string[], content: string, ttlMs?: number): void {
    if (!this.enabled) return;
    
    const key = this.generateKey(prompt, models);
    const entry: CacheEntry = {
      key,
      content,
      cachedAt: new Date().toISOString(),
      ttlMs: ttlMs || this.defaultTtlMs,
      accessCount: 1,
      lastAccessed: new Date().toISOString()
    };
    
    this.cache.set(key, entry);
    
    // Enforce max entries (LRU eviction)
    if (this.cache.size > this.maxEntries) {
      this.evictLRU();
    }
    
    // Persist to disk
    this.saveCache();
  }

  /**
   * Evict least recently used entry
   */
  private evictLRU(): void {
    let oldest: { key: string; time: string } | null = null;
    
    for (const [key, entry] of this.cache.entries()) {
      const time = entry.lastAccessed;
      if (!oldest || time < oldest.time) {
        oldest = { key, time };
      }
    }
    
    if (oldest) {
      this.cache.delete(oldest.key);
    }
  }

  /**
   * Clear all cache entries
   */
  clear(): void {
    this.cache.clear();
    this.hits = 0;
    this.misses = 0;
    this.saveCache();
  }

  /**
   * Remove expired entries
   */
  pruneExpired(): number {
    const now = Date.now();
    let removed = 0;
    
    for (const [key, entry] of this.cache.entries()) {
      const cachedAt = new Date(entry.cachedAt).getTime();
      const age = now - cachedAt;
      
      if (age > entry.ttlMs) {
        this.cache.delete(key);
        removed++;
      }
    }
    
    if (removed > 0) {
      this.saveCache();
    }
    
    return removed;
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    const expiredEntries = Array.from(this.cache.values()).filter(entry => {
      const cachedAt = new Date(entry.cachedAt).getTime();
      const age = Date.now() - cachedAt;
      return age > entry.ttlMs;
    }).length;
    
    const totalRequests = this.hits + this.misses;
    
    // Calculate disk size
    let diskSizeBytes = 0;
    try {
      if (fs.existsSync(this.cachePath)) {
        diskSizeBytes = fs.statSync(this.cachePath).size;
      }
    } catch (error) {
      // File doesn't exist yet
    }
    
    return {
      size: this.cache.size,
      hits: this.hits,
      misses: this.misses,
      hitRate: totalRequests > 0 ? this.hits / totalRequests : 0,
      diskSizeBytes,
      expiredEntries
    };
  }

  /**
   * Save cache to disk
   */
  private saveCache(): void {
    try {
      const dir = path.dirname(this.cachePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      
      const data = Array.from(this.cache.values());
      fs.writeFileSync(this.cachePath, JSON.stringify(data, null, 2), 'utf-8');
    } catch (error) {
      console.error('[MoA Cache] Failed to save cache:', error instanceof Error ? error.message : error);
    }
  }

  /**
   * Load cache from disk
   */
  private loadCache(): void {
    try {
      if (fs.existsSync(this.cachePath)) {
        const data = JSON.parse(fs.readFileSync(this.cachePath, 'utf-8'));
        this.cache = new Map(data.map((entry: CacheEntry) => [entry.key, entry]));
        
        // Prune expired entries on load
        const pruned = this.pruneExpired();
        if (pruned > 0) {
          console.log(`[MoA Cache] Pruned ${pruned} expired entries on load`);
        }
      }
    } catch (error) {
      console.error('[MoA Cache] Failed to load cache:', error instanceof Error ? error.message : error);
      this.cache = new Map();
    }
  }
}

/**
 * Default shared cache instance
 */
export const defaultCache = new MoACache();
