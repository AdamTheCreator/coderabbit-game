import './style.css';
import { startApp } from './game/app';
import { parseOptions } from './game/options';
import { randomSeed } from './game/seed';

startApp(document, parseOptions(window.location.search, randomSeed()));
