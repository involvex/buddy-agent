#!/usr/bin/env python3
"""
Enhanced Claude Code Notification System
Features:
- Webhook support for real-time responses
- Advanced error handling with retry logic
- Comprehensive logging with debug mode
- Multi-step conversation support
- Improved project context gathering
"""

import os
import sys
import json
import asyncio
import logging
import threading
import subprocess
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional, Dict, List, Any, Tuple
from enum import Enum
from collections import deque
from dataclasses import dataclass, asdict
from functools import wraps
import traceback

from dotenv import load_dotenv
from telegram import Bot, Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import Application, CallbackQueryHandler, MessageHandler, filters, ContextTypes

load_dotenv()

# Configuration Management
class Config:
    def __init__(self):
        self.config_file = Path(__file__).parent / "config.json"
        self.load_config()
        self.setup_logging()
    
    def load_config(self):
        """Load configuration from file with environment variable substitution"""
        if self.config_file.exists():
            with open(self.config_file, 'r') as f:
                self._config = json.load(f)
        else:
            self._config = self.get_default_config()
        
        # Substitute environment variables
        self._substitute_env_vars(self._config)
    
    def _substitute_env_vars(self, obj):
        """Recursively substitute environment variables in config"""
        if isinstance(obj, dict):
            for key, value in obj.items():
                if isinstance(value, str) and value.startswith("${") and value.endswith("}"):
                    env_var = value[2:-1]
                    obj[key] = os.getenv(env_var, value)
                else:
                    self._substitute_env_vars(value)
        elif isinstance(obj, list):
            for item in obj:
                self._substitute_env_vars(item)
    
    def get_default_config(self):
        """Return default configuration"""
        return {
            "telegram": {
                "bot_token": os.getenv("BOT_TOKEN", ""),
                "chat_id": os.getenv("TELEGRAM_CHAT_ID", "")
            },
            "notifications": {
                "timeout": 300,
                "retry": {"enabled": True, "max_attempts": 3, "delay": 2}
            },
            "logging": {
                "enabled": True,
                "level": "INFO",
                "file": "claude-hooks.log"
            }
        }
    
    def setup_logging(self):
        """Configure logging based on settings"""
        log_config = self._config.get("logging", {})
        
        if log_config.get("enabled", True):
            log_level = getattr(logging, log_config.get("level", "INFO"))
            
            # Configure root logger
            logging.basicConfig(
                level=log_level,
                format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
                handlers=[
                    logging.FileHandler(log_config.get("file", "claude-hooks.log")),
                    logging.StreamHandler(sys.stdout) if log_config.get("debug_mode", False) else logging.NullHandler()
                ]
            )
    
    def get(self, key_path: str, default=None):
        """Get config value using dot notation (e.g., 'telegram.bot_token')"""
        keys = key_path.split('.')
        value = self._config
        for key in keys:
            if isinstance(value, dict) and key in value:
                value = value[key]
            else:
                return default
        return value

# Global configuration instance
config = Config()
logger = logging.getLogger(__name__)

# Data Models
@dataclass
class NotificationContext:
    """Context information for notifications"""
    project_name: str
    project_type: str
    git_branch: str
    has_changes: bool
    working_directory: str
    recent_actions: List[str]
    claude_task: Optional[str] = None
    file_stats: Optional[Dict[str, int]] = None
    timestamp: datetime = None
    
    def __post_init__(self):
        if self.timestamp is None:
            self.timestamp = datetime.now()

@dataclass
class ConversationSession:
    """Multi-step conversation session"""
    session_id: str
    start_time: datetime
    messages: List[Dict[str, Any]]
    context: NotificationContext
    current_step: int = 0
    metadata: Dict[str, Any] = None
    
    def is_expired(self, timeout_seconds: int) -> bool:
        return (datetime.now() - self.start_time).seconds > timeout_seconds

# Error Handling Decorators
def with_retry(max_attempts: int = 3, delay: float = 2.0):
    """Decorator for retry logic"""
    def decorator(func):
        @wraps(func)
        async def wrapper(*args, **kwargs):
            for attempt in range(max_attempts):
                try:
                    return await func(*args, **kwargs)
                except Exception as e:
                    logger.warning(f"Attempt {attempt + 1} failed: {e}")
                    if attempt < max_attempts - 1:
                        await asyncio.sleep(delay * (attempt + 1))
                    else:
                        logger.error(f"All {max_attempts} attempts failed")
                        raise
            return None
        return wrapper
    return decorator

# Project Context Gathering
class ProjectContextGatherer:
    """Enhanced project context gathering"""
    
    @staticmethod
    def get_context() -> NotificationContext:
        """Gather comprehensive project context"""
        cwd = os.getcwd()
        project_name = os.path.basename(cwd)
        
        # Git information
        git_info = ProjectContextGatherer._get_git_info(cwd)
        
        # Project type detection
        project_type = ProjectContextGatherer._detect_project_type(cwd)
        
        # File statistics
        file_stats = ProjectContextGatherer._get_file_stats(cwd) if config.get("project_context.include_file_stats") else None
        
        # Recent actions (from a hypothetical action log)
        recent_actions = ProjectContextGatherer._get_recent_actions() if config.get("project_context.include_recent_actions") else []
        
        # Claude's current task (from todo list if available)
        claude_task = ProjectContextGatherer._get_claude_task() if config.get("project_context.include_claude_task") else None
        
        return NotificationContext(
            project_name=project_name,
            project_type=project_type,
            git_branch=git_info.get("branch", "unknown"),
            has_changes=git_info.get("has_changes", False),
            working_directory=cwd,
            recent_actions=recent_actions,
            claude_task=claude_task,
            file_stats=file_stats
        )
    
    @staticmethod
    def _get_git_info(cwd: str) -> Dict[str, Any]:
        """Get git repository information"""
        try:
            branch = subprocess.check_output(
                ['git', 'rev-parse', '--abbrev-ref', 'HEAD'],
                cwd=cwd, stderr=subprocess.DEVNULL
            ).decode().strip()
            
            status = subprocess.check_output(
                ['git', 'status', '--porcelain'],
                cwd=cwd, stderr=subprocess.DEVNULL
            ).decode()
            
            # Count different types of changes
            changes = {"added": 0, "modified": 0, "deleted": 0}
            for line in status.strip().split('\n'):
                if line:
                    if line[0] == 'A':
                        changes["added"] += 1
                    elif line[0] == 'M':
                        changes["modified"] += 1
                    elif line[0] == 'D':
                        changes["deleted"] += 1
            
            return {
                "branch": branch,
                "has_changes": bool(status.strip()),
                "changes": changes
            }
        except:
            return {"branch": "not-a-git-repo", "has_changes": False}
    
    @staticmethod
    def _detect_project_type(cwd: str) -> str:
        """Enhanced project type detection"""
        # Check for various project files and frameworks
        checks = [
            ("requirements.txt", "Python"),
            ("setup.py", "Python Package"),
            ("pyproject.toml", "Python (Poetry/Modern)"),
            ("package.json", ProjectContextGatherer._get_node_project_type),
            ("composer.json", "PHP/Laravel"),
            ("Cargo.toml", "Rust"),
            ("go.mod", "Go"),
            ("pom.xml", "Java (Maven)"),
            ("build.gradle", "Java (Gradle)"),
            (".csproj", "C#/.NET"),
            ("Gemfile", "Ruby"),
            ("mix.exs", "Elixir"),
        ]
        
        for filename, project_type in checks:
            path = Path(cwd) / filename
            if path.exists():
                if callable(project_type):
                    return project_type(path)
                return project_type
        
        return "Unknown"
    
    @staticmethod
    def _get_node_project_type(package_path: Path) -> str:
        """Determine specific Node.js project type"""
        try:
            with open(package_path, 'r') as f:
                pkg = json.load(f)
                
            # Check for common frameworks
            deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
            
            if "next" in deps:
                return "Next.js"
            elif "react" in deps:
                return "React"
            elif "vue" in deps:
                return "Vue.js"
            elif "@angular/core" in deps:
                return "Angular"
            elif "express" in deps:
                return "Express.js"
            else:
                return f"Node.js ({pkg.get('name', 'Unknown')})"
        except:
            return "Node.js"
    
    @staticmethod
    def _get_file_stats(cwd: str) -> Dict[str, int]:
        """Get file statistics for the project"""
        stats = {"total_files": 0, "total_dirs": 0}
        extensions = {}
        
        try:
            for root, dirs, files in os.walk(cwd):
                # Skip hidden and common ignore directories
                dirs[:] = [d for d in dirs if not d.startswith('.') and d not in ['node_modules', '__pycache__', 'venv']]
                
                stats["total_dirs"] += len(dirs)
                stats["total_files"] += len(files)
                
                for file in files:
                    ext = Path(file).suffix.lower()
                    if ext:
                        extensions[ext] = extensions.get(ext, 0) + 1
            
            # Get top 5 extensions
            top_extensions = sorted(extensions.items(), key=lambda x: x[1], reverse=True)[:5]
            stats["top_extensions"] = dict(top_extensions)
            
        except Exception as e:
            logger.error(f"Error getting file stats: {e}")
        
        return stats
    
    @staticmethod
    def _get_recent_actions() -> List[str]:
        """Get recent Claude actions from action log"""
        # This would integrate with Claude's action logging
        # For now, return mock data
        action_log_file = Path.cwd() / ".claude" / "action_log.json"
        if action_log_file.exists():
            try:
                with open(action_log_file, 'r') as f:
                    actions = json.load(f)
                return actions[-5:]  # Last 5 actions
            except:
                pass
        return []
    
    @staticmethod
    def _get_claude_task() -> Optional[str]:
        """Get Claude's current task from todo list"""
        # This would integrate with Claude's TodoWrite tool
        # Check for a todo file or API endpoint
        todo_file = Path.cwd() / ".claude" / "current_task.txt"
        if todo_file.exists():
            try:
                return todo_file.read_text().strip()
            except:
                pass
        return None

# Enhanced Notification Manager
class EnhancedNotificationManager:
    """Main notification manager with all enhanced features"""
    
    def __init__(self):
        self.bot_token = config.get("telegram.bot_token")
        self.chat_id = config.get("telegram.chat_id")
        self.bot = Bot(token=self.bot_token)
        self.sessions: Dict[str, ConversationSession] = {}
        self.message_queue = deque(maxlen=config.get("notifications.queue.max_size", 100))
        self.webhook_app = None
        
        if not self.bot_token or not self.chat_id:
            logger.error("Bot token or chat ID not configured")
            raise ValueError("Missing Telegram configuration")
    
    async def send_notification(self, message: str, context: Optional[NotificationContext] = None, 
                              interactive: bool = False, options: List[str] = None) -> Optional[str]:
        """Send a notification with optional interactivity"""
        if context is None:
            context = ProjectContextGatherer.get_context()
        
        # Format message with context
        formatted_message = self._format_message(message, context)
        
        # Send with retry logic if configured
        if config.get("notifications.retry.enabled"):
            return await self._send_with_retry(formatted_message, interactive, options)
        else:
            return await self._send_once(formatted_message, interactive, options)
    
    def _format_message(self, message: str, context: NotificationContext) -> str:
        """Format message with rich context"""
        lines = ["🤖 <b>Claude Code Notification</b>\n"]
        
        # Project info
        if context.project_name:
            lines.append(f"📁 Project: <b>{context.project_name}</b>")
        
        if context.project_type != "Unknown":
            lines.append(f"🔧 Type: {context.project_type}")
        
        # Git info
        if context.git_branch and context.git_branch != "not-a-git-repo":
            status_icon = "🔴" if context.has_changes else "🟢"
            lines.append(f"🌿 Branch: {context.git_branch} {status_icon}")
        
        # Current task
        if context.claude_task:
            lines.append(f"📋 Task: {context.claude_task}")
        
        # File stats
        if context.file_stats:
            lines.append(f"📊 Files: {context.file_stats.get('total_files', 0)} in {context.file_stats.get('total_dirs', 0)} directories")
        
        # Recent actions
        if context.recent_actions:
            lines.append("\n🕒 Recent Actions:")
            for action in context.recent_actions[-3:]:
                lines.append(f"  • {action}")
        
        # Main message
        lines.append(f"\n💬 {message}")
        
        # Timestamp
        lines.append(f"\n🕐 {context.timestamp.strftime('%Y-%m-%d %H:%M:%S')}")
        
        return "\n".join(lines)
    
    @with_retry(max_attempts=config.get("notifications.retry.max_attempts", 3))
    async def _send_with_retry(self, message: str, interactive: bool, options: List[str]) -> Optional[str]:
        """Send notification with retry logic"""
        return await self._send_once(message, interactive, options)
    
    async def _send_once(self, message: str, interactive: bool, options: List[str]) -> Optional[str]:
        """Send notification once"""
        try:
            if interactive and options:
                return await self._send_interactive(message, options)
            else:
                await self.bot.send_message(
                    chat_id=self.chat_id,
                    text=message,
                    parse_mode='HTML'
                )
                return None
        except Exception as e:
            logger.error(f"Failed to send notification: {e}")
            raise
    
    async def _send_interactive(self, message: str, options: List[str]) -> Optional[str]:
        """Send interactive notification with buttons"""
        keyboard = []
        for option in options:
            keyboard.append([InlineKeyboardButton(option, callback_data=option)])
        
        reply_markup = InlineKeyboardMarkup(keyboard)
        
        sent_message = await self.bot.send_message(
            chat_id=self.chat_id,
            text=message,
            reply_markup=reply_markup,
            parse_mode='HTML'
        )
        
        # Start webhook or polling for response
        if config.get("telegram.webhook.enabled"):
            return await self._wait_for_webhook_response(sent_message.message_id)
        else:
            return await self._poll_for_response(sent_message.message_id)
    
    async def _poll_for_response(self, message_id: int) -> Optional[str]:
        """Poll for user response"""
        timeout = config.get("notifications.timeout", 300)
        start_time = datetime.now()
        
        while (datetime.now() - start_time).seconds < timeout:
            try:
                updates = await self.bot.get_updates(timeout=10)
                
                for update in updates:
                    if update.callback_query and update.callback_query.message.message_id == message_id:
                        response = update.callback_query.data
                        
                        # Acknowledge callback
                        await self.bot.answer_callback_query(update.callback_query.id)
                        
                        # Update message
                        await self.bot.edit_message_text(
                            chat_id=self.chat_id,
                            message_id=message_id,
                            text=f"{update.callback_query.message.text}\n\n✅ You selected: {response}",
                            parse_mode='HTML'
                        )
                        
                        # Clear this update
                        await self.bot.get_updates(offset=update.update_id + 1)
                        
                        return response
                
                await asyncio.sleep(1)
            except Exception as e:
                logger.error(f"Error polling for response: {e}")
        
        return None
    
    async def _wait_for_webhook_response(self, message_id: int) -> Optional[str]:
        """Wait for webhook response (to be implemented)"""
        # This would integrate with a webhook server
        logger.info("Webhook response handling not yet implemented")
        return None

# Multi-step Conversation Support
class ConversationManager:
    """Manage multi-step conversations"""
    
    def __init__(self, notification_manager: EnhancedNotificationManager):
        self.notification_manager = notification_manager
        self.active_sessions: Dict[str, ConversationSession] = {}
    
    async def start_conversation(self, initial_message: str, session_id: str = None) -> str:
        """Start a new conversation session"""
        if session_id is None:
            session_id = f"session_{datetime.now().timestamp()}"
        
        context = ProjectContextGatherer.get_context()
        session = ConversationSession(
            session_id=session_id,
            start_time=datetime.now(),
            messages=[{"role": "assistant", "content": initial_message}],
            context=context
        )
        
        self.active_sessions[session_id] = session
        
        # Send initial message
        response = await self.notification_manager.send_notification(
            initial_message,
            context=context,
            interactive=True
        )
        
        if response:
            session.messages.append({"role": "user", "content": response})
        
        return session_id
    
    async def continue_conversation(self, session_id: str, message: str, options: List[str] = None) -> Optional[str]:
        """Continue an existing conversation"""
        session = self.active_sessions.get(session_id)
        if not session:
            logger.error(f"Session {session_id} not found")
            return None
        
        # Check if session expired
        if session.is_expired(config.get("conversation.session_timeout", 600)):
            logger.info(f"Session {session_id} expired")
            del self.active_sessions[session_id]
            return None
        
        session.messages.append({"role": "assistant", "content": message})
        
        # Send message and get response
        response = await self.notification_manager.send_notification(
            message,
            context=session.context,
            interactive=bool(options),
            options=options
        )
        
        if response:
            session.messages.append({"role": "user", "content": response})
        
        return response
    
    def end_conversation(self, session_id: str):
        """End a conversation session"""
        if session_id in self.active_sessions:
            # Store conversation history if configured
            if config.get("conversation.store_history"):
                self._store_conversation_history(self.active_sessions[session_id])
            
            del self.active_sessions[session_id]
    
    def _store_conversation_history(self, session: ConversationSession):
        """Store conversation history for analysis"""
        history_dir = Path.cwd() / ".claude" / "conversation_history"
        history_dir.mkdir(parents=True, exist_ok=True)
        
        history_file = history_dir / f"{session.session_id}.json"
        with open(history_file, 'w') as f:
            json.dump(asdict(session), f, indent=2, default=str)

# Main entry points
async def send_simple_notification(message: str):
    """Send a simple notification"""
    manager = EnhancedNotificationManager()
    await manager.send_notification(message)

async def send_interactive_notification(question: str, options: List[str], timeout: int = None):
    """Send an interactive notification and return response"""
    if timeout:
        config._config["notifications"]["timeout"] = timeout
    
    manager = EnhancedNotificationManager()
    response = await manager.send_notification(question, interactive=True, options=options)
    
    if response:
        # Save response for Claude to pick up
        response_file = Path.cwd() / config.get("response_handling.response_file", "telegram_response.json")
        with open(response_file, 'w') as f:
            json.dump({
                "response": response,
                "timestamp": datetime.now().isoformat(),
                "question": question
            }, f)
        
        logger.info(f"Response saved to {response_file}")
    
    return response

async def start_multi_step_conversation(initial_message: str, session_id: str = None):
    """Start a multi-step conversation"""
    manager = EnhancedNotificationManager()
    conv_manager = ConversationManager(manager)
    
    session_id = await conv_manager.start_conversation(initial_message, session_id)
    
    # Save session ID for future use
    session_file = Path.cwd() / ".claude" / "active_session.txt"
    session_file.parent.mkdir(exist_ok=True)
    session_file.write_text(session_id)
    
    return session_id

# CLI Interface
def main():
    """Main entry point for CLI usage"""
    import argparse
    
    parser = argparse.ArgumentParser(description="Enhanced Claude Code Notification System")
    parser.add_argument("message", help="Notification message")
    parser.add_argument("--interactive", "-i", action="store_true", help="Send interactive notification")
    parser.add_argument("--options", "-o", nargs="+", help="Options for interactive notification")
    parser.add_argument("--timeout", "-t", type=int, help="Timeout in seconds")
    parser.add_argument("--conversation", "-c", action="store_true", help="Start multi-step conversation")
    parser.add_argument("--session-id", "-s", help="Session ID for conversation")
    parser.add_argument("--debug", "-d", action="store_true", help="Enable debug mode")
    
    args = parser.parse_args()
    
    if args.debug:
        config._config["logging"]["debug_mode"] = True
        config.setup_logging()
    
    try:
        if args.conversation:
            asyncio.run(start_multi_step_conversation(args.message, args.session_id))
        elif args.interactive and args.options:
            asyncio.run(send_interactive_notification(args.message, args.options, args.timeout))
        else:
            asyncio.run(send_simple_notification(args.message))
    except KeyboardInterrupt:
        logger.info("Interrupted by user")
        sys.exit(1)
    except Exception as e:
        logger.error(f"Error: {e}")
        if args.debug:
            traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()