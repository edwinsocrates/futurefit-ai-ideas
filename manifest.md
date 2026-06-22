```json
{
  "display_information": {
    "name": "ideas",
    "description": "Submit ideas directly to Canny from Slack",
    "background_color": "#1264A3"
  },
  "features": {
    "bot_user": {
      "display_name": "ideas",
      "always_online": true
    },
    "shortcuts": [
      {
        "name": "Submit an Idea",
        "type": "global",
        "callback_id": "idea_shortcut",
        "description": "Submit customer, growth, or market ideas directly to Canny"
      }
    ],
    "slash_commands": [
      {
        "command": "/ideas",
        "url": "https://ideas-sand-delta.vercel.app/api/slack/events",
        "description": "Submit customer, growth, or market ideas directly to Canny",
        "should_escape": false
      }
    ]
  },
  "oauth_config": {
    "scopes": {
      "bot": [
        "commands",
        "chat:write",
        "chat:write.public"
      ]
    }
  },
  "settings": {
    "interactivity": {
      "is_enabled": true,
      "request_url": "https://ideas-sand-delta.vercel.app/api/slack/events"
    },
    "org_deploy_enabled": false,
    "socket_mode_enabled": false,
    "token_rotation_enabled": false
  }
}
```
