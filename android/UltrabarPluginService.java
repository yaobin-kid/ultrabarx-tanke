package com.tank.game;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

import com.ultrabar.plugin.PluginClient;
import com.ultrabar.plugin.callback.ModuleEventResponder;
import com.ultrabar.plugin.callback.PluginListener;
import com.ultrabar.plugin.model.ModuleEventPayload;
import com.ultrabar.plugin.model.ModuleType;
import com.ultrabar.plugin.model.RegisterPayload;
import com.ultrabar.plugin.model.RegisterResultPayload;

import java.util.Map;

/**
 * Ultrabar 插件后台服务：向 LineOS 注册插件并订阅 KNOB_KEY 模块事件。
 * <p>
 * 旋钮(action=rotate) -> 调整炮管角度；旋钮自带按键(action=button) -> 发射炮弹。
 * 仅当游戏处于"A 回合瞄准中"（由网页通过 ModuleBridge 上报）时消费事件，
 * 否则显式 ignore，让事件继续流向其它插件。
 */
public class UltrabarPluginService extends Service {

    private static final String TAG = "UltrabarPlugin";
    private static final String CHANNEL_ID = "tanke_plugin_channel";
    private static final int NOTIFICATION_ID = 1101;

    private PluginClient client;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        startForeground(NOTIFICATION_ID, buildNotification());
        startClient();
    }

    private void startClient() {
        client = new PluginClient(); // 默认连接 127.0.0.1:39001

        RegisterPayload rp = new RegisterPayload();
        rp.name = "Tank Battle";
        rp.packageName = getPackageName(); // 必须与 applicationId 一致
        rp.isConfig = false;
        client.setRegisterConfig(rp);

        client.setPluginListener(new PluginListener() {
            @Override
            public void onRegisterSuccess(RegisterResultPayload result) {
                Log.i(TAG, "注册成功");
                logModules();
            }

            @Override
            public void onRegisterFailed(Throwable t) {
                Log.w(TAG, "注册失败: " + t.getMessage());
            }

            @Override
            public void onModuleEvent(ModuleEventPayload payload, ModuleEventResponder responder) {
                handleModuleEvent(payload, responder);
            }
        });

        // 订阅旋钮模块（同时覆盖 rotate 与 button 两类事件）
        client.subscribeModuleEvents(ModuleType.KNOB_KEY);
        client.startAsync();
    }

    // 注册成功后查询在线模块，便于确认旋钮模块是否可用（日志调试）
    private void logModules() {
        try {
            client.queryModules().thenAccept(
                    new java.util.function.Consumer<com.ultrabar.plugin.model.QueryModulesResultPayload>() {
                        @Override
                        public void accept(com.ultrabar.plugin.model.QueryModulesResultPayload result) {
                            if (result == null || result.modules == null) return;
                            for (com.ultrabar.plugin.model.ModuleInfo m : result.modules) {
                                Log.i(TAG, "模块 " + m.module + " id=" + m.moduleId + " online=" + m.online);
                            }
                        }
                    });
        } catch (Exception e) {
            Log.w(TAG, "queryModules failed: " + e.getMessage());
        }
    }

    private void handleModuleEvent(ModuleEventPayload payload, ModuleEventResponder responder) {
        // 事件里的 appState 是"本插件自己"的前后台状态
        if (!ModuleEventPayload.APP_STATE_FOREGROUND.equals(payload.appState)) {
            responder.ignore("background");
            return;
        }
        // 网页已暂停/非瞄准状态时不抢占事件
        if (!ModuleBridge.isAccepting()) {
            responder.ignore("not accepting input");
            return;
        }

        String action = payload.action;
        if ("rotate".equals(action)) {
            int dir = intOf(mapGet(payload.event, "value"), 0);
            if (dir == 0) {
                responder.ignore("no value");
                return;
            }
            responder.consume();
            Log.i(TAG, "旋钮旋转 " + dir);
            ModuleBridge.dispatchRotate(dir);
        } else if ("button".equals(action)) {
            int act = intOf(mapGet(payload.event, "action"), -1);
            if (act < 0) {
                responder.ignore("no button action");
                return;
            }
            responder.consume();
            ModuleBridge.dispatchButton(act);
        } else {
            responder.ignore("unsupported action");
        }
    }

    @SuppressWarnings("unchecked")
    private static Object mapGet(Object event, String key) {
        if (event instanceof Map) {
            return ((Map<String, Object>) event).get(key);
        }
        return null;
    }

    private static int intOf(Object o, int fallback) {
        if (o instanceof Number) return ((Number) o).intValue();
        if (o instanceof String) {
            try {
                return Integer.parseInt((String) o);
            } catch (NumberFormatException ignored) {
            }
        }
        return fallback;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "Plugin background service", NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);
        }
    }

    private Notification buildNotification() {
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder = new Notification.Builder(this, CHANNEL_ID);
        } else {
            builder = new Notification.Builder(this);
        }
        return builder
                .setContentTitle("Tank Battle")
                .setContentText("Rotate the knob to aim, press it to fire")
                .setSmallIcon(android.R.drawable.ic_menu_compass)
                .setOngoing(true)
                .build();
    }

    @Override
    public void onDestroy() {
        if (client != null) {
            client.stop();
            client = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
