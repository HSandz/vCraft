import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { loadConfig } from '../config.js';
import { databaseOptions } from './options.js';

export default new DataSource(databaseOptions(loadConfig().databaseUrl));
