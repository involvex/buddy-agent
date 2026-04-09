#!/usr/bin/env bun
import React from 'react';
import { render } from 'ink';
import { App } from './tui.js';
import { loadConfig } from './config.js';

const config = loadConfig(process.argv.slice(2));

render(React.createElement(App, { config }));
